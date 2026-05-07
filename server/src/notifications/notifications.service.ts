import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma.service';

export type NotifType = 'LEVEL_UP' | 'BADGE_EARNED' | 'NEW_FOLLOWER' | 'REVIEW_LIKED' | 'COMMENT_REPLY' | 'MENTION';

@Injectable()
export class NotificationsService {
  constructor(private prisma: PrismaService) {}

  /** Crée une notification (fire-and-forget depuis les autres services). */
  async push(userId: string, type: NotifType, payload: Record<string, unknown>) {
    await this.prisma.notification.create({
      data: { userId, type, payload: JSON.stringify(payload) },
    });
  }

  /** Récupère les notifications non lues (max 20). */
  async getUnread(userId: string) {
    const rows = await this.prisma.notification.findMany({
      where:   { userId, read: false },
      orderBy: { createdAt: 'desc' },
      take:    20,
    });
    return rows.map((n) => ({ ...n, payload: JSON.parse(n.payload) }));
  }

  /** Compte les non-lues (pour le badge numérique). */
  async countUnread(userId: string): Promise<number> {
    return this.prisma.notification.count({ where: { userId, read: false } });
  }

  /** Marque comme lues : soit toutes, soit une liste d'IDs. */
  async markRead(userId: string, ids?: string[]) {
    await this.prisma.notification.updateMany({
      where: { userId, ...(ids ? { id: { in: ids } } : {}) },
      data:  { read: true },
    });
    return { ok: true };
  }
}
