import {
  Injectable, NotFoundException, ForbiddenException, ConflictException,
} from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import { SocialService } from '../social/social.service';

function slugify(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD').replace(/[̀-ͯ]/g, '') // accents
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .slice(0, 60) || 'liste';
}

const LIST_SUMMARY = {
  id: true, title: true, description: true, isPublic: true,
  slug: true, createdAt: true, updatedAt: true,
  _count: { select: { items: true } },
  items: {
    orderBy: { order: 'asc' as const },
    take: 1,
    select: { game: { select: { coverUrl: true } } },
  },
};

const LIST_SUMMARY_WITH_USER = {
  ...LIST_SUMMARY,
  _count: { select: { items: true, likes: true } },
  user: {
    select: { id: true, username: true, displayName: true, avatarUrl: true, accentColor: true },
  },
};

@Injectable()
export class ListsService {
  constructor(
    private prisma: PrismaService,
    private social: SocialService,
  ) {}

  // ─── Exploration publique ────────────────────────────────────────────────────

  /**
   * Recherche parmi toutes les listes publiques.
   * Sans query → renvoie les plus récentes (30).
   * Avec query → filtre par titre de liste OU username/displayName du créateur.
   */
  async explore(q?: string) {
    const where: any = {
      isPublic: true,
      user: { isPublic: true },
    };

    if (q && q.trim().length > 0) {
      const term = q.trim();
      where.OR = [
        { title:       { contains: term, mode: 'insensitive' } },
        { description: { contains: term, mode: 'insensitive' } },
        { user: { username:    { contains: term, mode: 'insensitive' } } },
        { user: { displayName: { contains: term, mode: 'insensitive' } } },
      ];
    }

    return this.prisma.gameList.findMany({
      where,
      select: LIST_SUMMARY_WITH_USER,
      orderBy: { updatedAt: 'desc' },
      take: 40,
    });
  }

  // ─── Création ────────────────────────────────────────────────────────────────

  async create(userId: string, title: string, description?: string, isPublic = true) {
    const base = slugify(title);
    // Déduplique le slug si nécessaire
    let slug = base;
    let attempt = 0;
    while (await this.prisma.gameList.findUnique({ where: { userId_slug: { userId, slug } } })) {
      attempt++;
      slug = `${base}-${attempt}`;
    }

    const list = await this.prisma.gameList.create({
      data: { userId, title, description, isPublic, slug },
      select: LIST_SUMMARY,
    });

    // Feed event si liste publique
    if (isPublic) {
      this.social.pushEvent(userId, 'LIST_CREATED' as any, {
        payload: { listId: list.id, listTitle: title },
      }).catch(() => {});
    }

    return list;
  }

  // ─── Lecture ─────────────────────────────────────────────────────────────────

  /** Mes listes (toutes, publiques + privées). */
  async findMyLists(userId: string) {
    return this.prisma.gameList.findMany({
      where: { userId },
      select: LIST_SUMMARY,
      orderBy: { updatedAt: 'desc' },
    });
  }

  /** Listes publiques d'un utilisateur. */
  async findPublicLists(username: string) {
    const user = await this.prisma.user.findUnique({
      where: { username }, select: { id: true, isPublic: true },
    });
    if (!user) throw new NotFoundException('Utilisateur non trouvé');
    if (!user.isPublic) throw new ForbiddenException('Profil privé');

    return this.prisma.gameList.findMany({
      where: { userId: user.id, isPublic: true },
      select: LIST_SUMMARY,
      orderBy: { updatedAt: 'desc' },
    });
  }

  /** Détail d'une liste avec tous ses items. */
  async findOne(listId: string, viewerId: string | null) {
    const list = await this.prisma.gameList.findUnique({
      where: { id: listId },
      include: {
        user: {
          select: { id: true, username: true, displayName: true, avatarUrl: true, accentColor: true },
        },
        items: {
          orderBy: { order: 'asc' },
          include: {
            game: { select: { id: true, title: true, coverUrl: true, platform: true, genres: true } },
          },
        },
      },
    });

    if (!list) throw new NotFoundException('Liste introuvable');
    const isOwner = viewerId === list.userId;
    if (!list.isPublic && !isOwner) throw new ForbiddenException('Cette liste est privée');

    return { ...list, isOwner };
  }

  // ─── Modification ─────────────────────────────────────────────────────────────

  async update(listId: string, userId: string, data: {
    title?: string; description?: string; isPublic?: boolean;
  }) {
    await this.assertOwner(listId, userId);
    return this.prisma.gameList.update({
      where: { id: listId },
      data,
      select: LIST_SUMMARY,
    });
  }

  async remove(listId: string, userId: string) {
    await this.assertOwner(listId, userId);
    await this.prisma.gameList.delete({ where: { id: listId } });
    return { ok: true };
  }

  // ─── Items ────────────────────────────────────────────────────────────────────

  async addItem(listId: string, userId: string, gameId: number, note?: string) {
    await this.assertOwner(listId, userId);

    // Vérifie que le jeu existe
    const game = await this.prisma.game.findUnique({
      where: { id: gameId }, select: { id: true },
    });
    if (!game) throw new NotFoundException('Jeu introuvable');

    const existing = await this.prisma.gameListItem.findUnique({
      where: { listId_gameId: { listId, gameId } },
    });
    if (existing) throw new ConflictException('Jeu déjà dans la liste');

    // Ordre = dernier + 1
    const last = await this.prisma.gameListItem.findFirst({
      where: { listId }, orderBy: { order: 'desc' }, select: { order: true },
    });
    const order = (last?.order ?? -1) + 1;

    const item = await this.prisma.gameListItem.create({
      data: { listId, gameId, note, order },
      include: { game: { select: { id: true, title: true, coverUrl: true, platform: true } } },
    });

    // Touch la liste pour updatedAt
    await this.prisma.gameList.update({
      where: { id: listId }, data: { updatedAt: new Date() },
    });

    return item;
  }

  async removeItem(listId: string, userId: string, gameId: number) {
    await this.assertOwner(listId, userId);
    await this.prisma.gameListItem.deleteMany({ where: { listId, gameId } });
    await this.prisma.gameList.update({ where: { id: listId }, data: { updatedAt: new Date() } });
    return { ok: true };
  }

  async updateItemNote(listId: string, userId: string, gameId: number, note: string) {
    await this.assertOwner(listId, userId);
    return this.prisma.gameListItem.update({
      where: { listId_gameId: { listId, gameId } },
      data: { note },
    });
  }

  /** Réordonne les items selon la liste d'IDs de jeux fournie. */
  async reorder(listId: string, userId: string, orderedGameIds: number[]) {
    await this.assertOwner(listId, userId);
    await Promise.all(
      orderedGameIds.map((gameId, index) =>
        this.prisma.gameListItem.updateMany({
          where: { listId, gameId },
          data: { order: index },
        }),
      ),
    );
    return { ok: true };
  }

  /** IDs des listes qui contiennent un jeu donné (pour l'utilisateur courant). */
  async getListsForGame(userId: string, gameId: number) {
    const lists = await this.prisma.gameList.findMany({
      where: {
        userId,
        items: { some: { gameId } },
      },
      select: { id: true, title: true, slug: true },
    });
    return lists;
  }

  // ─── Helpers ──────────────────────────────────────────────────────────────────

  private async assertOwner(listId: string, userId: string) {
    const list = await this.prisma.gameList.findUnique({
      where: { id: listId }, select: { userId: true },
    });
    if (!list) throw new NotFoundException('Liste introuvable');
    if (list.userId !== userId) throw new ForbiddenException('Non autorisé');
    return list;
  }
}
