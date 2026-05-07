import { Injectable, NotFoundException, ForbiddenException } from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import { UpdateProfileDto } from './dto/update-profile.dto';
import { GamificationService } from '../gamification/gamification.service';
import { BADGE_DEFS, XP_PER_LEVEL } from '../gamification/gamification.constants';

// Champs publics du profil — utilisés à la fois pour /me et /users/:username
const PROFILE_SELECT = {
  id: true,
  email: true,
  username: true,
  displayName: true,
  avatarUrl: true,
  bannerUrl: true,
  bio: true,
  accentColor: true,
  location: true,
  birthYear: true,
  isPublic: true,
  pinnedGameIds: true,
  pinnedBadgeIds: true,
  xp: true,
  level: true,
  createdAt: true,
  // ─── Contacts sociaux (Phase E) ──────────────────────────────────────────
  discordTag:   true,
  twitterUrl:   true,
  twitchUrl:    true,
  steamUrl:     true,
  psnId:        true,
  xboxGamertag: true,
  badges: { select: { badgeId: true, earnedAt: true }, orderBy: { earnedAt: 'asc' as const } },
} as const;

@Injectable()
export class UsersService {
  constructor(
    private prisma: PrismaService,
    private gamification: GamificationService,
  ) {}

  /** Profil + stats du user authentifié (toujours accessible). */
  async getProfile(userId: string) {
    return this.buildProfile(userId, /* viewerIsOwner */ true);
  }

  /**
   * Profil public d'un autre utilisateur. Respecte `isPublic` :
   * si false, on renvoie 403 sauf si le viewer est le propriétaire.
   */
  async getPublicProfile(username: string, viewerId: string | null) {
    const target = await this.prisma.user.findUnique({
      where: { username },
      select: { id: true, isPublic: true },
    });
    if (!target) throw new NotFoundException('Utilisateur non trouvé');
    const isOwner = viewerId === target.id;
    if (!target.isPublic && !isOwner) {
      throw new ForbiddenException('Ce profil est privé');
    }
    return this.buildProfile(target.id, isOwner);
  }

  /** Construction commune du payload profil (stats + pinned games hydratés). */
  private async buildProfile(userId: string, viewerIsOwner: boolean) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: PROFILE_SELECT,
    });
    if (!user) throw new NotFoundException('Utilisateur non trouvé');

    // Email caché aux visiteurs externes (privacy basique)
    if (!viewerIsOwner) (user as any).email = undefined;

    const library = await this.prisma.userGame.findMany({
      where: { userId },
      include: { game: true },
    });

    const totalPlayTime = library.reduce((acc, e) => acc + e.playTime, 0);
    const byStatus = library.reduce(
      (acc, e) => { acc[e.status] = (acc[e.status] || 0) + 1; return acc; },
      {} as Record<string, number>,
    );
    const completedCount = library.filter(
      (e) => e.status === 'COMPLETED' || e.status === 'FULL_COMPLETED',
    ).length;
    const ratedEntries = library.filter((e) => e.rating);
    const averageRating =
      ratedEntries.length > 0
        ? Math.round(ratedEntries.reduce((acc, e) => acc + (e.rating || 0), 0) / ratedEntries.length * 10) / 10
        : null;

    // Top genres depuis les jeux de la bibliothèque
    const genreCounts: Record<string, number> = {};
    library.forEach((entry) => {
      if (entry.game.genres) {
        try {
          const genres: string[] = JSON.parse(entry.game.genres);
          genres.forEach((g) => { genreCounts[g] = (genreCounts[g] || 0) + 1; });
        } catch {}
      }
    });
    const topGenres = Object.entries(genreCounts)
      .sort(([, a], [, b]) => b - a)
      .slice(0, 10)
      .map(([genre, count]) => ({ genre, count }));

    // ── Activité mensuelle (12 derniers mois) ─────────────────────────────────
    const now = new Date();
    // Construire la liste des 12 mois attendus (clé YYYY-MM + label)
    const months = Array.from({ length: 12 }, (_, i) => {
      const d = new Date(now.getFullYear(), now.getMonth() - (11 - i), 1);
      return {
        key: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`,
        label: d.toLocaleDateString('fr-FR', { month: 'short', year: '2-digit' }),
        added: 0,
        completed: 0,
      };
    });
    const monthIndex = new Map(months.map((m, i) => [m.key, i]));
    const toKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;

    library.forEach((e) => {
      const addedKey = toKey(new Date(e.addedAt));
      const addedIdx = monthIndex.get(addedKey);
      if (addedIdx !== undefined) months[addedIdx].added++;

      if (e.status === 'COMPLETED' || e.status === 'FULL_COMPLETED') {
        const completedKey = toKey(new Date(e.updatedAt));
        const completedIdx = monthIndex.get(completedKey);
        if (completedIdx !== undefined) months[completedIdx].completed++;
      }
    });

    const activityByMonth = months.map(({ label, added, completed }) => ({ month: label, added, completed }));

    // ── Répartition par plateforme (ownedPlatform) ────────────────────────────
    const platformCounts: Record<string, number> = {};
    library.forEach((e) => {
      const p = e.ownedPlatform?.trim() || 'Non renseigné';
      platformCounts[p] = (platformCounts[p] || 0) + 1;
    });
    const byPlatform = Object.entries(platformCounts)
      .sort(([, a], [, b]) => b - a)
      .slice(0, 8)
      .map(([platform, count]) => ({ platform, count }));

    // ── Distribution des notes (1-10) ─────────────────────────────────────────
    const ratingBuckets = new Array(10).fill(0);
    library.forEach((e) => { if (e.rating != null && e.rating >= 1 && e.rating <= 10) ratingBuckets[e.rating - 1]++; });
    const ratingDistribution = ratingBuckets.map((count, i) => ({ rating: i + 1, count }));

    // ── Taux de complétion ────────────────────────────────────────────────────
    const startedCount = library.filter((e) =>
      ['PLAYING', 'COMPLETED', 'FULL_COMPLETED', 'DROPPED'].includes(e.status),
    ).length;
    const completionRate = startedCount > 0
      ? Math.round((completedCount / startedCount) * 100)
      : null;

    // ── Hydratation des jeux épinglés (pinnedGameIds) ─────────────────────────
    let pinnedGames: any[] = [];
    if (user.pinnedGameIds) {
      try {
        const ids: number[] = JSON.parse(user.pinnedGameIds).slice(0, 10);
        if (ids.length > 0) {
          const games = await this.prisma.game.findMany({
            where: { id: { in: ids } },
            select: { id: true, title: true, coverUrl: true, platform: true },
          });
          // Préserve l'ordre d'épinglage défini par l'utilisateur
          const byId = new Map(games.map((g) => [g.id, g]));
          pinnedGames = ids.map((id) => byId.get(id)).filter(Boolean);
        }
      } catch { /* JSON corrompu : on ignore */ }
    }

    // ── Hydratation des badges ────────────────────────────────────────────────
    const earnedBadgeMap = new Map(
      (user as any).badges?.map((b: any) => [b.badgeId, b.earnedAt]) ?? [],
    );
    const badges = BADGE_DEFS.map((def) => ({
      id:       def.id,
      label:    def.label,
      icon:     def.icon,
      desc:     def.desc,
      isSecret: def.isSecret ?? false,
      earned:   earnedBadgeMap.has(def.id),
      earnedAt: earnedBadgeMap.get(def.id) ?? null,
    }));

    // ── Hydratation des badges épinglés ────────────────────────────────────────
    const badgeDefMap = new Map(BADGE_DEFS.map((d) => [d.id, d]));
    let pinnedBadges: any[] = [];
    if ((user as any).pinnedBadgeIds) {
      try {
        const ids: string[] = JSON.parse((user as any).pinnedBadgeIds).slice(0, 5);
        pinnedBadges = ids
          .map((id) => {
            const def = badgeDefMap.get(id);
            if (!def || !earnedBadgeMap.has(id)) return null;
            return {
              id:       def.id,
              label:    def.label,
              icon:     def.icon,
              desc:     def.desc,
              isSecret: def.isSecret ?? false,
              earnedAt: earnedBadgeMap.get(id) ?? null,
            };
          })
          .filter(Boolean);
      } catch { /* JSON corrompu */ }
    }

    // ── Infos XP ─────────────────────────────────────────────────────────────
    const rawXP   = (user as any).xp   ?? 0;
    const rawLvl  = (user as any).level ?? 1;
    const xpInfo  = {
      xp:               rawXP,
      level:            rawLvl,
      xpInCurrentLevel: rawXP % XP_PER_LEVEL,
      xpToNextLevel:    XP_PER_LEVEL - (rawXP % XP_PER_LEVEL),
      xpPerLevel:       XP_PER_LEVEL,
    };

    // pinnedGameIds / pinnedBadgeIds / badges bruts sont des détails internes — on expose les formes hydratées
    const { pinnedGameIds: _drop, pinnedBadgeIds: _dropPB, badges: _dropB, xp: _dropXp, level: _dropLvl, ...publicUser } = user as any;

    return {
      ...publicUser,
      pinnedGames,
      pinnedBadges,
      badges,
      xpInfo,
      stats: {
        totalGames: library.length,
        totalPlayTime,
        completedCount,
        averageRating,
        byStatus,
        topGenres,
        activityByMonth,
        byPlatform,
        ratingDistribution,
        completionRate,
        startedCount,
      },
    };
  }

  /** Recherche d'utilisateurs publics par username ou displayName. */
  async searchUsers(q: string) {
    if (!q || q.trim().length < 1) return [];
    const term = q.trim();
    const users = await this.prisma.user.findMany({
      where: {
        isPublic: true,
        OR: [
          { username:    { contains: term, mode: 'insensitive' } },
          { displayName: { contains: term, mode: 'insensitive' } },
        ],
      },
      select: {
        id: true, username: true, displayName: true,
        avatarUrl: true, accentColor: true, bio: true, level: true,
        _count: { select: { library: true } },
      },
      orderBy: { username: 'asc' },
      take: 20,
    });
    return users;
  }

  /** Met à jour les badges épinglés (max 5, doivent être gagnés). */
  async updatePinnedBadges(userId: string, badgeIds: string[]) {
    // Vérifie que les badges fournis sont bien gagnés par ce user
    const earned = await this.prisma.userBadge.findMany({
      where: { userId },
      select: { badgeId: true },
    });
    const earnedSet = new Set(earned.map((b) => b.badgeId));
    const cleaned = [...new Set(
      (badgeIds ?? []).filter((id) => typeof id === 'string' && earnedSet.has(id)),
    )].slice(0, 5);

    await this.prisma.user.update({
      where: { id: userId },
      data: { pinnedBadgeIds: cleaned.length > 0 ? JSON.stringify(cleaned) : null },
    });
    return { pinnedBadgeIds: cleaned };
  }

  async updateProfile(userId: string, data: UpdateProfileDto) {
    // pinnedGameIds : on stocke en JSON (champ String côté DB)
    const { pinnedGameIds, ...rest } = data;
    const dbData: Record<string, any> = { ...rest };
    if (pinnedGameIds !== undefined) {
      // Filtre IDs invalides + dédup + cap à 10 (Top 10 personnel)
      const cleaned = [...new Set(pinnedGameIds.filter((n) => Number.isInteger(n)))].slice(0, 10);
      dbData.pinnedGameIds = cleaned.length > 0 ? JSON.stringify(cleaned) : null;
    }

    await this.prisma.user.update({ where: { id: userId }, data: dbData });
    // Gamification (fire-and-forget)
    this.gamification.rewardProfileUpdate(userId).catch(() => {});
    // On renvoie le profil complet hydraté pour faciliter le refresh frontend
    return this.buildProfile(userId, true);
  }
}
