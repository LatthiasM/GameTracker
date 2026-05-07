import { Injectable, NotFoundException, BadRequestException, ForbiddenException } from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import { NotificationsService } from '../notifications/notifications.service';

@Injectable()
export class SocialService {
  constructor(
    private prisma: PrismaService,
    private notifications: NotificationsService,
  ) {}

  // ─── Follow / Unfollow ───────────────────────────────────────────────────

  async follow(followerId: string, targetUsername: string) {
    const target = await this.prisma.user.findUnique({
      where: { username: targetUsername },
      select: { id: true, isPublic: true },
    });
    if (!target) throw new NotFoundException('Utilisateur non trouvé');
    if (target.id === followerId) throw new BadRequestException('Tu ne peux pas te suivre toi-même');
    if (!target.isPublic) throw new ForbiddenException('Ce profil est privé');

    const existing = await this.prisma.follow.findUnique({
      where: { followerId_followingId: { followerId, followingId: target.id } },
    });

    await this.prisma.follow.upsert({
      where:  { followerId_followingId: { followerId, followingId: target.id } },
      create: { followerId, followingId: target.id },
      update: {},
    });

    // Notification NEW_FOLLOWER pour la cible (seulement au 1er follow)
    if (!existing) {
      const follower = await this.prisma.user.findUnique({
        where:  { id: followerId },
        select: { username: true, displayName: true, avatarUrl: true },
      });
      if (follower) {
        this.notifications.push(target.id, 'NEW_FOLLOWER', {
          username:    follower.username,
          displayName: follower.displayName,
          avatarUrl:   follower.avatarUrl,
        }).catch(() => {});
      }
    }

    return { following: true };
  }

  async unfollow(followerId: string, targetUsername: string) {
    const target = await this.prisma.user.findUnique({
      where: { username: targetUsername },
      select: { id: true },
    });
    if (!target) throw new NotFoundException('Utilisateur non trouvé');

    await this.prisma.follow.deleteMany({
      where: { followerId, followingId: target.id },
    });
    return { following: false };
  }

  /** Vérifie si followerId suit targetUsername. */
  async isFollowing(followerId: string | null, targetUsername: string): Promise<boolean> {
    if (!followerId) return false;
    const target = await this.prisma.user.findUnique({
      where: { username: targetUsername },
      select: { id: true },
    });
    if (!target) return false;
    const row = await this.prisma.follow.findUnique({
      where: { followerId_followingId: { followerId, followingId: target.id } },
    });
    return !!row;
  }

  // ─── Listes followers / following ───────────────────────────────────────

  async getFollowers(username: string) {
    const user = await this.prisma.user.findUnique({ where: { username }, select: { id: true } });
    if (!user) throw new NotFoundException('Utilisateur non trouvé');

    const rows = await this.prisma.follow.findMany({
      where: { followingId: user.id },
      include: {
        follower: { select: { id: true, username: true, displayName: true, avatarUrl: true, accentColor: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
    return rows.map((r) => r.follower);
  }

  async getFollowing(username: string) {
    const user = await this.prisma.user.findUnique({ where: { username }, select: { id: true } });
    if (!user) throw new NotFoundException('Utilisateur non trouvé');

    const rows = await this.prisma.follow.findMany({
      where: { followerId: user.id },
      include: {
        following: { select: { id: true, username: true, displayName: true, avatarUrl: true, accentColor: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
    return rows.map((r) => r.following);
  }

  async getStats(username: string) {
    const user = await this.prisma.user.findUnique({ where: { username }, select: { id: true } });
    if (!user) throw new NotFoundException('Utilisateur non trouvé');

    const [followersCount, followingCount] = await Promise.all([
      this.prisma.follow.count({ where: { followingId: user.id } }),
      this.prisma.follow.count({ where: { followerId: user.id } }),
    ]);
    return { followersCount, followingCount };
  }

  // ─── Feed d'activité ─────────────────────────────────────────────────────

  /**
   * Crée un événement dans le feed d'un utilisateur.
   * Appelé en fire-and-forget depuis les autres services.
   */
  async pushEvent(
    userId: string,
    type: 'GAME_ADDED' | 'STATUS_CHANGED' | 'GAME_RATED' | 'BADGE_EARNED',
    opts: {
      gameId?: number;
      gameTitle?: string;
      coverUrl?: string;
      payload?: Record<string, unknown>;
    } = {},
  ) {
    await this.prisma.feedEvent.create({
      data: {
        userId,
        type: type as any,
        gameId:    opts.gameId    ?? null,
        gameTitle: opts.gameTitle ?? null,
        coverUrl:  opts.coverUrl  ?? null,
        payload:   opts.payload   ? JSON.stringify(opts.payload) : null,
      },
    });
  }

  /**
   * Feed personnalisé : événements des users suivis + le mien,
   * triés par date décroissante, paginés (20 par page).
   */
  async getFeed(userId: string, cursor?: string) {
    // Récupère les IDs suivis
    const follows = await this.prisma.follow.findMany({
      where: { followerId: userId },
      select: { followingId: true },
    });
    const feedUserIds = [userId, ...follows.map((f) => f.followingId)];

    const events = await this.prisma.feedEvent.findMany({
      where: { userId: { in: feedUserIds } },
      include: {
        user: {
          select: { id: true, username: true, displayName: true, avatarUrl: true, accentColor: true },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 20,
      ...(cursor ? { skip: 1, cursor: { id: cursor } } : {}),
    });

    return {
      events: events.map((e) => ({
        ...e,
        payload: e.payload ? JSON.parse(e.payload) : null,
      })),
      nextCursor: events.length === 20 ? events[events.length - 1].id : null,
    };
  }

  /**
   * Feed global : événements de TOUS les utilisateurs publics,
   * triés par date décroissante, paginés (20 par page).
   * Ne nécessite pas d'authentification.
   */
  async getGlobalFeed(cursor?: string) {
    const events = await this.prisma.feedEvent.findMany({
      where: {
        user: { isPublic: true },
      },
      include: {
        user: {
          select: { id: true, username: true, displayName: true, avatarUrl: true, accentColor: true },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 20,
      ...(cursor ? { skip: 1, cursor: { id: cursor } } : {}),
    });

    return {
      events: events.map((e) => ({
        ...e,
        payload: e.payload ? JSON.parse(e.payload) : null,
      })),
      nextCursor: events.length === 20 ? events[events.length - 1].id : null,
    };
  }

  // ─── Blocage utilisateur ─────────────────────────────────────────────────

  async blockUser(blockerId: string, targetUsername: string) {
    const target = await this.prisma.user.findUnique({
      where: { username: targetUsername },
      select: { id: true },
    });
    if (!target) throw new NotFoundException('Utilisateur non trouvé');
    if (target.id === blockerId) throw new BadRequestException('Tu ne peux pas te bloquer toi-même');

    await this.prisma.block.upsert({
      where:  { blockerId_blockedId: { blockerId, blockedId: target.id } },
      create: { blockerId, blockedId: target.id },
      update: {},
    });

    // Supprime le follow dans les deux sens
    await this.prisma.follow.deleteMany({
      where: {
        OR: [
          { followerId: blockerId, followingId: target.id },
          { followerId: target.id, followingId: blockerId },
        ],
      },
    });

    return { blocked: true };
  }

  async unblockUser(blockerId: string, targetUsername: string) {
    const target = await this.prisma.user.findUnique({
      where: { username: targetUsername },
      select: { id: true },
    });
    if (!target) throw new NotFoundException('Utilisateur non trouvé');

    await this.prisma.block.deleteMany({
      where: { blockerId, blockedId: target.id },
    });
    return { blocked: false };
  }

  async isBlocked(userId: string, targetUsername: string): Promise<{ blockedByMe: boolean; blockedByThem: boolean }> {
    const target = await this.prisma.user.findUnique({
      where: { username: targetUsername },
      select: { id: true },
    });
    if (!target) return { blockedByMe: false, blockedByThem: false };

    const [byMe, byThem] = await Promise.all([
      this.prisma.block.findUnique({ where: { blockerId_blockedId: { blockerId: userId, blockedId: target.id } } }),
      this.prisma.block.findUnique({ where: { blockerId_blockedId: { blockerId: target.id, blockedId: userId } } }),
    ]);
    return { blockedByMe: !!byMe, blockedByThem: !!byThem };
  }

  // ─── Jeux tendances ───────────────────────────────────────────────────────
  //
  // Algo composite :
  //   40% — note moyenne communauté Gametracker sur la période (échelle 0-10)
  //   60% — volume d'interactions récentes (reviews + likes + commentaires)
  //          en log10 pour éviter que les blockbusters écrasent tout
  //
  // Si la période donnée retourne moins de 5 jeux, on élargit automatiquement.

  async getTrending(period: 'week' | 'month' | 'all' = 'week') {
    const since = period === 'week'
      ? new Date(Date.now() - 7  * 24 * 3600 * 1000)
      : period === 'month'
      ? new Date(Date.now() - 30 * 24 * 3600 * 1000)
      : null;

    const recentReviews = await this.prisma.review.findMany({
      where: since ? { createdAt: { gte: since } } : {},
      select: {
        gameId:       true,
        rating:       true,
        commentCount: true,
        game:         { select: { id: true, title: true, coverUrl: true } },
        _count:       { select: { likes: true } },
      },
    });

    // Élargit si trop peu de jeux différents trouvés
    if (new Set(recentReviews.map((r) => r.gameId)).size < 5 && period !== 'all') {
      return this.getTrending(period === 'week' ? 'month' : 'all');
    }

    // Agrège par jeu
    type GameAgg = {
      game:           { id: number; title: string; coverUrl: string | null };
      ratings:        number[];
      recentLikes:    number;
      recentComments: number;
      reviewCount:    number;
    };
    const gameMap = new Map<number, GameAgg>();

    for (const r of recentReviews) {
      if (!gameMap.has(r.gameId)) {
        gameMap.set(r.gameId, {
          game:           r.game,
          ratings:        [],
          recentLikes:    0,
          recentComments: 0,
          reviewCount:    0,
        });
      }
      const g = gameMap.get(r.gameId)!;
      g.ratings.push(r.rating);
      g.recentLikes    += r._count.likes;
      g.recentComments += r.commentCount;
      g.reviewCount++;
    }

    // Calcul du score et tri
    const results = [...gameMap.values()]
      .map((g) => {
        const avgRating   = g.ratings.reduce((a, b) => a + b, 0) / g.ratings.length;
        const interactions = g.reviewCount + g.recentLikes + g.recentComments;

        // Score : note communauté (0-10 → 0-100) × 40% + interactions log × 60%
        const ratingScore      = (avgRating / 10) * 100 * 0.4;
        const interactionScore = Math.log10(interactions + 1) * 40 * 0.6;
        const score            = ratingScore + interactionScore;

        return {
          game:           g.game,
          avgRating:      Math.round(avgRating * 10) / 10,
          reviewCount:    g.reviewCount,
          recentLikes:    g.recentLikes,
          recentComments: g.recentComments,
          interactions,
          score,
        };
      })
      .sort((a, b) => b.score - a.score)
      .slice(0, 20);

    return results;
  }

  // ─── Trending reviews ────────────────────────────────────────────────────
  // Reviews les plus likées sur la période donnée, avec infos jeu + auteur.

  async getTrendingReviews(period: 'week' | 'month' | 'all' = 'week') {
    const since = period === 'week'
      ? new Date(Date.now() - 7  * 24 * 3600 * 1000)
      : period === 'month'
      ? new Date(Date.now() - 30 * 24 * 3600 * 1000)
      : null;

    const reviews = await this.prisma.review.findMany({
      where: {
        body: { not: null },        // n'affiche que les reviews avec texte
        ...(since ? { createdAt: { gte: since } } : {}),
      },
      include: {
        user: { select: { id: true, username: true, displayName: true, avatarUrl: true, accentColor: true } },
        game: { select: { id: true, title: true, coverUrl: true } },
        _count: { select: { likes: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 200, // pool large, on trie par likes ensuite
    });

    return reviews
      .map((r) => ({ ...r, likeCount: r._count.likes }))
      .sort((a, b) => b.likeCount - a.likeCount || new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .slice(0, 30);
  }

  // ─── Score de compatibilité ───────────────────────────────────────────────

  /**
   * Score de compatibilité entre l'utilisateur courant et un autre.
   * Basé sur : overlap de jeux (Jaccard), genres communs, ratings similaires.
   * Retourne un score de 0 à 100.
   */
  async getCompatibility(userId: string, targetUsername: string) {
    const target = await this.prisma.user.findUnique({
      where: { username: targetUsername },
      select: { id: true, isPublic: true, username: true, displayName: true, avatarUrl: true },
    });
    if (!target) throw new NotFoundException('Utilisateur non trouvé');
    if (!target.isPublic && target.id !== userId) throw new ForbiddenException('Profil privé');

    const [myLib, theirLib] = await Promise.all([
      this.prisma.userGame.findMany({
        where: { userId },
        select: { gameId: true, rating: true, status: true, game: { select: { genres: true } } },
      }),
      this.prisma.userGame.findMany({
        where: { userId: target.id },
        select: { gameId: true, rating: true, status: true, game: { select: { genres: true } } },
      }),
    ]);

    if (myLib.length === 0 || theirLib.length === 0) {
      return { score: 0, details: { gameOverlap: 0, genreMatch: 0, ratingAffinity: 0 }, sharedGames: [] };
    }

    const myIds   = new Set(myLib.map((e) => e.gameId));
    const theirIds = new Set(theirLib.map((e) => e.gameId));

    // ── 1. Jaccard sur les jeux (40 pts) ──────────────────────────────────
    const intersection = [...myIds].filter((id) => theirIds.has(id));
    const union        = new Set([...myIds, ...theirIds]);
    const jaccard      = intersection.length / union.size;
    const gameOverlap  = Math.round(jaccard * 100);

    // ── 2. Overlap de genres (30 pts) ─────────────────────────────────────
    const extractGenres = (lib: typeof myLib) => {
      const counts: Record<string, number> = {};
      lib.forEach((e) => {
        if (e.game?.genres) {
          try { (JSON.parse(e.game.genres) as string[]).forEach((g) => { counts[g] = (counts[g] || 0) + 1; }); }
          catch {}
        }
      });
      return counts;
    };
    const myGenres    = extractGenres(myLib);
    const theirGenres = extractGenres(theirLib);
    const allGenres   = new Set([...Object.keys(myGenres), ...Object.keys(theirGenres)]);

    let genreNumerator = 0, genreDenominator = 0;
    allGenres.forEach((g) => {
      const a = myGenres[g] || 0, b = theirGenres[g] || 0;
      genreNumerator   += Math.min(a, b);
      genreDenominator += Math.max(a, b);
    });
    const genreMatch = genreDenominator > 0 ? Math.round((genreNumerator / genreDenominator) * 100) : 0;

    // ── 3. Affinité de notation (30 pts) ──────────────────────────────────
    const myRatings    = new Map(myLib.filter((e) => e.rating != null).map((e) => [e.gameId, e.rating!]));
    const theirRatings = new Map(theirLib.filter((e) => e.rating != null).map((e) => [e.gameId, e.rating!]));
    const commonRated  = [...myRatings.keys()].filter((id) => theirRatings.has(id));

    let ratingAffinity = 50; // neutre si pas de jeux notés en commun
    if (commonRated.length > 0) {
      const diffs = commonRated.map((id) => Math.abs(myRatings.get(id)! - theirRatings.get(id)!));
      const avgDiff = diffs.reduce((a, b) => a + b, 0) / diffs.length;
      // 0 de diff → 100, 9 de diff → 0
      ratingAffinity = Math.round(Math.max(0, 100 - (avgDiff / 9) * 100));
    }

    // ── Score final pondéré ────────────────────────────────────────────────
    const score = Math.round(gameOverlap * 0.4 + genreMatch * 0.3 + ratingAffinity * 0.3);

    // ── Jeux partagés (top 6 pour affichage) ──────────────────────────────
    const sharedGameIds = intersection.slice(0, 6);
    const sharedGames = sharedGameIds.length > 0
      ? await this.prisma.game.findMany({
          where: { id: { in: sharedGameIds } },
          select: { id: true, title: true, coverUrl: true },
        })
      : [];

    return {
      score,
      details: { gameOverlap, genreMatch, ratingAffinity },
      sharedGames,
      sharedCount: intersection.length,
    };
  }

  // ─── Tags communautaires ──────────────────────────────────────────────────

  /** Retourne les tags d'un jeu avec leur count, triés par popularité. */
  async getGameTags(gameId: number, userId?: string) {
    const rows = await this.prisma.gameTag.groupBy({
      by: ['tag'],
      where: { gameId },
      _count: { tag: true },
      orderBy: { _count: { tag: 'desc' } },
      take: 30,
    });

    // Si connecté, indique quels tags le user a déjà posés
    const myTags = userId
      ? await this.prisma.gameTag.findMany({ where: { gameId, userId }, select: { tag: true } })
      : [];
    const myTagSet = new Set(myTags.map((t) => t.tag));

    return rows.map((r) => ({
      tag:    r.tag,
      count:  r._count.tag,
      byMe:   myTagSet.has(r.tag),
    }));
  }

  /** Ajoute un tag (max 5 tags par user par jeu, 40 chars, alphanum + tiret + espace). */
  async addTag(gameId: number, userId: string, rawTag: string) {
    const tag = rawTag.toLowerCase().trim().replace(/[^a-z0-9àâäéèêëîïôöùûüç\- ]/g, '').slice(0, 40);
    if (!tag) throw new BadRequestException('Tag invalide');

    const existing = await this.prisma.gameTag.count({ where: { gameId, userId } });
    if (existing >= 5) throw new BadRequestException('Maximum 5 tags par jeu');

    await this.prisma.gameTag.upsert({
      where:  { gameId_userId_tag: { gameId, userId, tag } },
      create: { gameId, userId, tag },
      update: {},
    });
    return { tag, added: true };
  }

  /** Supprime un tag posé par le user. */
  async removeTag(gameId: number, userId: string, tag: string) {
    await this.prisma.gameTag.deleteMany({ where: { gameId, userId, tag } });
    return { tag, added: false };
  }
}
