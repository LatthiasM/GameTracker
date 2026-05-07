import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import { NotificationsService } from '../notifications/notifications.service';

@Injectable()
export class LikesService {
  constructor(
    private prisma: PrismaService,
    private notifications: NotificationsService,
  ) {}

  // ─── Toggle like review ───────────────────────────────────────────────────

  async toggleReviewLike(userId: string, reviewId: string) {
    const review = await this.prisma.review.findUnique({
      where: { id: reviewId },
      include: { game: { select: { title: true } } },
    });
    if (!review) throw new NotFoundException('Review introuvable');
    if (review.userId === userId) throw new BadRequestException('Tu ne peux pas liker ta propre review');

    const existing = await this.prisma.like.findUnique({
      where: { userId_reviewId: { userId, reviewId } },
    });

    if (existing) {
      await this.prisma.like.delete({ where: { id: existing.id } });
    } else {
      await this.prisma.like.create({ data: { userId, reviewId } });

      // Notif à l'auteur de la review (fire-and-forget)
      const liker = await this.prisma.user.findUnique({
        where: { id: userId },
        select: { username: true, displayName: true, avatarUrl: true },
      });
      if (liker) {
        this.notifications.push(review.userId, 'REVIEW_LIKED', {
          likerUsername:    liker.username,
          likerDisplayName: liker.displayName,
          likerAvatarUrl:   liker.avatarUrl,
          gameTitle:        review.game.title,
          reviewId,
        }).catch(() => {});
      }
    }

    const count = await this.prisma.like.count({ where: { reviewId } });
    return { liked: !existing, count };
  }

  // ─── Toggle like liste ────────────────────────────────────────────────────

  async toggleListLike(userId: string, listId: string) {
    const list = await this.prisma.gameList.findUnique({ where: { id: listId } });
    if (!list) throw new NotFoundException('Liste introuvable');
    if (list.userId === userId) throw new BadRequestException('Tu ne peux pas liker ta propre liste');
    if (!list.isPublic) throw new BadRequestException('Liste privée');

    const existing = await this.prisma.like.findUnique({
      where: { userId_listId: { userId, listId } },
    });

    if (existing) {
      await this.prisma.like.delete({ where: { id: existing.id } });
    } else {
      await this.prisma.like.create({ data: { userId, listId } });
    }

    const count = await this.prisma.like.count({ where: { listId } });
    return { liked: !existing, count };
  }

  // ─── Likers d'une review ─────────────────────────────────────────────────

  async getReviewLikers(reviewId: string) {
    const likes = await this.prisma.like.findMany({
      where: { reviewId },
      select: {
        user: { select: { id: true, username: true, displayName: true, avatarUrl: true, accentColor: true } },
        createdAt: true,
      },
      orderBy: { createdAt: 'desc' },
      take: 20,
    });
    return likes.map((l) => l.user);
  }

  // ─── Statuts pour un utilisateur ─────────────────────────────────────────

  async getReviewLikeStatus(userId: string, reviewIds: string[]) {
    if (!reviewIds.length) return {};
    const likes = await this.prisma.like.findMany({
      where: { userId, reviewId: { in: reviewIds } },
      select: { reviewId: true },
    });
    const counts = await this.prisma.like.groupBy({
      by: ['reviewId'],
      where: { reviewId: { in: reviewIds } },
      _count: { id: true },
    });
    const likedSet = new Set(likes.map((l) => l.reviewId!));
    const countMap = Object.fromEntries(counts.map((c) => [c.reviewId, c._count.id]));
    return Object.fromEntries(
      reviewIds.map((id) => [id, { liked: likedSet.has(id), count: countMap[id] ?? 0 }]),
    );
  }

  async getListLikeStatus(userId: string | null, listId: string) {
    const count = await this.prisma.like.count({ where: { listId } });
    if (!userId) return { liked: false, count };
    const existing = await this.prisma.like.findUnique({
      where: { userId_listId: { userId, listId } },
    });
    return { liked: !!existing, count };
  }
}
