import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import {
  BADGE_DEFS,
  EASTER_EGG_DEFS,
  BadgeStats,
  XP_PER_LEVEL,
  XP_REWARDS,
  computeLevel,
} from './gamification.constants';
import { SocialService } from '../social/social.service';
import { NotificationsService } from '../notifications/notifications.service';

@Injectable()
export class GamificationService {
  constructor(
    private prisma: PrismaService,
    private social: SocialService,
    private notifications: NotificationsService,
  ) {}

  // ─── Ajouter de l'XP ─────────────────────────────────────────────────────

  async addXP(userId: string, amount: number): Promise<void> {
    if (amount <= 0) return;

    // Récupère l'ancien niveau avant la mise à jour
    const before = await this.prisma.user.findUnique({
      where: { id: userId }, select: { level: true },
    });
    const oldLevel = before?.level ?? 1;

    const user = await this.prisma.user.update({
      where: { id: userId },
      data:  { xp: { increment: amount } },
      select: { xp: true },
    });
    const newLevel = computeLevel(user.xp);

    // Met à jour le niveau stocké
    await this.prisma.user.update({
      where: { id: userId },
      data:  { level: newLevel },
    });

    // Notification de montée de niveau (fire-and-forget)
    if (newLevel > oldLevel) {
      this.notifications.push(userId, 'LEVEL_UP', { level: newLevel }).catch(() => {});
    }
  }

  // ─── Vérifier & attribuer les badges mérités ─────────────────────────────

  async checkBadges(userId: string): Promise<string[]> {
    // Récupère toutes les infos nécessaires en une requête
    const [user, library] = await Promise.all([
      this.prisma.user.findUnique({
        where: { id: userId },
        select: {
          xp: true, level: true,
          avatarUrl: true, bio: true, location: true, accentColor: true,
          badges: { select: { badgeId: true } },
        },
      }),
      this.prisma.userGame.findMany({
        where: { userId },
        select: { status: true, rating: true, isFavorite: true, playTime: true },
      }),
    ]);
    if (!user) return [];

    const earnedIds = new Set(user.badges.map((b) => b.badgeId));

    const completedCount = library.filter(
      (e) => e.status === 'COMPLETED' || e.status === 'FULL_COMPLETED',
    ).length;

    const stats: BadgeStats = {
      totalGames:         library.length,
      completedCount,
      fullCompletedCount: library.filter((e) => e.status === 'FULL_COMPLETED').length,
      ratedCount:         library.filter((e) => e.rating != null).length,
      totalPlayTime:      library.reduce((acc, e) => acc + e.playTime, 0),
      droppedCount:       library.filter((e) => e.status === 'DROPPED').length,
      favoritesCount:     library.filter((e) => e.isFavorite).length,
      hasAvatar:          !!user.avatarUrl,
      hasBio:             !!user.bio && user.bio.trim().length > 0,
      hasLocation:        !!user.location,
      hasAccentColor:     !!user.accentColor,
      level:              user.level,
    };

    // Filtre les badges pas encore gagnés et vérif condition
    const newBadgeIds = BADGE_DEFS
      .filter((def) => !earnedIds.has(def.id) && def.condition(stats))
      .map((def) => def.id);

    if (newBadgeIds.length > 0) {
      await this.prisma.userBadge.createMany({
        data: newBadgeIds.map((badgeId) => ({ userId, badgeId })),
        skipDuplicates: true,
      });

      // Feed + notification pour chaque badge (fire-and-forget)
      for (const badgeId of newBadgeIds) {
        const def = BADGE_DEFS.find((d) => d.id === badgeId);
        this.social.pushEvent(userId, 'BADGE_EARNED', {
          payload: { badgeId, label: def?.label, icon: def?.icon },
        }).catch(() => {});
        this.notifications.push(userId, 'BADGE_EARNED', {
          badgeId, label: def?.label ?? badgeId, icon: def?.icon ?? '🏅',
        }).catch(() => {});
      }
    }

    return newBadgeIds;
  }

  // ─── Récompense composite selon l'action utilisateur ─────────────────────

  /**
   * Appelé par LibraryService après chaque mutation.
   * `prevStatus` = statut avant la mise à jour (null si nouvel ajout).
   */
  async rewardLibraryAction(
    userId: string,
    action: 'add' | 'status_change' | 'rate' | 'notes',
    opts: {
      prevStatus?: string | null;
      newStatus?: string;
      hasNotes?: boolean;
      hasRating?: boolean;
    } = {},
  ) {
    let xp = 0;

    if (action === 'add') {
      xp += XP_REWARDS.ADD_GAME;
    }

    if (action === 'status_change' || action === 'add') {
      const status = opts.newStatus;
      if (status === 'PLAYING')         xp += XP_REWARDS.STATUS_PLAYING;
      if (status === 'COMPLETED')       xp += XP_REWARDS.STATUS_COMPLETED;
      if (status === 'FULL_COMPLETED')  xp += XP_REWARDS.STATUS_FULL;
      if (status === 'DROPPED')         xp += XP_REWARDS.STATUS_DROPPED;
    }

    if (action === 'rate' && opts.hasRating) {
      xp += XP_REWARDS.RATE_GAME;
    }

    if (action === 'notes' && opts.hasNotes) {
      xp += XP_REWARDS.WRITE_NOTES;
    }

    if (xp > 0) await this.addXP(userId, xp);
    await this.checkBadges(userId);
  }

  /**
   * Appelé par UsersService après updateProfile.
   * Vérifie le badge "profil complet" et octroie l'XP one-shot si
   * le profil vient d'atteindre l'état "complet" (avatar + bio).
   */
  async rewardProfileUpdate(userId: string) {
    // XP one-shot "profil complet" — on vérifie si le badge existait déjà
    const existing = await this.prisma.userBadge.findUnique({
      where: { userId_badgeId: { userId, badgeId: 'profile_full' } },
    });
    if (!existing) {
      // Vérifie si maintenant éligible
      const user = await this.prisma.user.findUnique({
        where: { id: userId },
        select: { avatarUrl: true, bio: true, location: true, accentColor: true },
      });
      if (user?.avatarUrl && user.bio && user.location && user.accentColor) {
        await this.addXP(userId, XP_REWARDS.PROFILE_COMPLETE);
      }
    }
    await this.checkBadges(userId);
  }

  // ─── Récupérer les badges d'un utilisateur (hydratés) ────────────────────

  async getBadges(userId: string) {
    const userBadges = await this.prisma.userBadge.findMany({
      where: { userId },
      orderBy: { earnedAt: 'asc' },
    });
    const earnedMap = new Map(userBadges.map((b) => [b.badgeId, b.earnedAt]));

    // On retourne tous les badges avec earned=true/false pour afficher les non-débloqués en grisé
    return BADGE_DEFS.map((def) => ({
      id:       def.id,
      label:    def.label,
      icon:     def.icon,
      desc:     def.desc,
      isSecret: def.isSecret ?? false,
      earned:   earnedMap.has(def.id),
      earnedAt: earnedMap.get(def.id) ?? null,
    }));
  }

  /** Retourne les infos XP/level du user (pour le profil). */
  async getXPInfo(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { xp: true, level: true },
    });
    if (!user) return null;
    const xpInCurrentLevel = user.xp % XP_PER_LEVEL;
    const xpToNextLevel    = XP_PER_LEVEL - xpInCurrentLevel;
    return {
      xp:               user.xp,
      level:            user.level,
      xpInCurrentLevel,
      xpToNextLevel,
      xpPerLevel:       XP_PER_LEVEL,
    };
  }

  // ─── Easter eggs ─────────────────────────────────────────────────────────

  async unlockEasterEgg(userId: string, code: string) {
    const def = EASTER_EGG_DEFS.find((e) => e.code === code);
    if (!def) return { unlocked: false, reason: 'unknown_code' };

    // Idempotent — déjà obtenu ?
    const existing = await this.prisma.userBadge.findUnique({
      where: { userId_badgeId: { userId, badgeId: def.badgeId } },
    });
    if (existing) return { unlocked: false, reason: 'already_earned', badge: def };

    // Attribuer le badge + XP en transaction
    await this.prisma.$transaction([
      this.prisma.userBadge.create({ data: { userId, badgeId: def.badgeId } }),
      this.prisma.user.update({
        where: { id: userId },
        data:  { xp: { increment: def.xp } },
      }),
    ]);

    // Recalcul du niveau
    await this.checkBadges(userId);

    // Feed event + notif (fire & forget)
    this.social.pushEvent(userId, 'BADGE_EARNED', {
      payload: { badgeId: def.badgeId, label: def.label, icon: def.icon },
    }).catch(() => {});
    this.notifications.push(userId, 'BADGE_EARNED', {
      badgeId: def.badgeId, label: def.label, icon: def.icon,
    }).catch(() => {});

    return { unlocked: true, badge: def };
  }
}
