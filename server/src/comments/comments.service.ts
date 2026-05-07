import { Injectable, NotFoundException, BadRequestException, ForbiddenException } from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import { NotificationsService } from '../notifications/notifications.service';

// ─── Helper : extrait les @mentions d'un texte ───────────────────────────────
function extractMentions(body: string): string[] {
  const matches = [...body.matchAll(/@([a-zA-Z0-9_]+)/g)];
  return [...new Set(matches.map((m) => m[1]))];
}

const COMMENT_SELECT = {
  id: true,
  body: true,
  likeCount: true,
  parentId: true,
  createdAt: true,
  user: {
    select: { id: true, username: true, displayName: true, avatarUrl: true, accentColor: true },
  },
};

@Injectable()
export class CommentsService {
  constructor(
    private prisma: PrismaService,
    private notifications: NotificationsService,
  ) {}

  // ─── Récupère les commentaires d'une review (top-level + replies imbriquées) ──

  async getComments(reviewId: string, viewerId?: string) {
    // Charge les commentaires top-level avec leurs replies
    const topLevel = await this.prisma.reviewComment.findMany({
      where:   { reviewId, parentId: null },
      select:  {
        ...COMMENT_SELECT,
        replies: {
          select:  COMMENT_SELECT,
          orderBy: { createdAt: 'asc' },
        },
      },
      orderBy: { createdAt: 'asc' },
    });

    if (!viewerId) return topLevel;

    // Enrichit avec likedByMe pour le viewer connecté
    const allIds = [
      ...topLevel.map((c) => c.id),
      ...topLevel.flatMap((c) => c.replies.map((r) => r.id)),
    ];
    const myLikes = await this.prisma.commentLike.findMany({
      where: { userId: viewerId, commentId: { in: allIds } },
      select: { commentId: true },
    });
    const likedSet = new Set(myLikes.map((l) => l.commentId));

    return topLevel.map((c) => ({
      ...c,
      likedByMe: likedSet.has(c.id),
      replies: c.replies.map((r) => ({ ...r, likedByMe: likedSet.has(r.id) })),
    }));
  }

  // ─── Ajoute un commentaire (ou une réponse) ───────────────────────────────

  async addComment(
    userId: string,
    reviewId: string,
    body: string,
    parentId?: string,
  ) {
    const trimmed = body.trim();
    if (!trimmed) throw new BadRequestException('Le commentaire ne peut pas être vide');
    if (trimmed.length > 500) throw new BadRequestException('Commentaire trop long (max 500 caractères)');

    const review = await this.prisma.review.findUnique({
      where:  { id: reviewId },
      select: { id: true, userId: true, game: { select: { title: true } } },
    });
    if (!review) throw new NotFoundException('Review introuvable');

    // Vérifie que le parentId appartient bien à cette review et est top-level
    if (parentId) {
      const parent = await this.prisma.reviewComment.findUnique({
        where: { id: parentId },
        select: { reviewId: true, parentId: true },
      });
      if (!parent) throw new NotFoundException('Commentaire parent introuvable');
      if (parent.reviewId !== reviewId) throw new BadRequestException('Commentaire parent hors contexte');
      if (parent.parentId) throw new BadRequestException('Les réponses imbriquées au-delà du 1er niveau ne sont pas supportées');
    }

    const author = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { username: true, displayName: true, avatarUrl: true },
    });
    if (!author) throw new NotFoundException('Utilisateur introuvable');

    const [comment] = await this.prisma.$transaction([
      this.prisma.reviewComment.create({
        data: { reviewId, userId, body: trimmed, parentId: parentId ?? null },
        select: { ...COMMENT_SELECT, replies: false },
      }),
      this.prisma.review.update({
        where: { id: reviewId },
        data:  { commentCount: { increment: 1 } },
      }),
    ]);

    // ── Notifications fire-and-forget ──────────────────────────────────────

    // 1. Notif "réponse" à l'auteur du commentaire parent
    if (parentId) {
      const parent = await this.prisma.reviewComment.findUnique({
        where:  { id: parentId },
        select: { userId: true },
      });
      if (parent && parent.userId !== userId) {
        this.notifications.push(parent.userId, 'COMMENT_REPLY', {
          commenterUsername:    author.username,
          commenterDisplayName: author.displayName,
          commenterAvatarUrl:   author.avatarUrl,
          gameTitle:            review.game.title,
          reviewId,
          commentId:            comment.id,
        }).catch(() => {});
      }
    }

    // 2. Notif "nouveau commentaire" à l'auteur de la review (si pas lui-même et pas déjà notifié via reply)
    if (review.userId !== userId && !parentId) {
      this.notifications.push(review.userId, 'COMMENT_REPLY', {
        commenterUsername:    author.username,
        commenterDisplayName: author.displayName,
        commenterAvatarUrl:   author.avatarUrl,
        gameTitle:            review.game.title,
        reviewId,
        commentId:            comment.id,
      }).catch(() => {});
    }

    // 3. Notifs @mentions
    const mentions = extractMentions(trimmed).filter((u) => u !== author.username);
    if (mentions.length > 0) {
      const mentionedUsers = await this.prisma.user.findMany({
        where:  { username: { in: mentions } },
        select: { id: true, username: true },
      });
      for (const mu of mentionedUsers) {
        if (mu.id !== userId) {
          this.notifications.push(mu.id, 'MENTION', {
            mentionerUsername:    author.username,
            mentionerDisplayName: author.displayName,
            gameTitle:            review.game.title,
            reviewId,
            commentId:            comment.id,
          }).catch(() => {});
        }
      }
    }

    return { ...comment, likedByMe: false, replies: [] };
  }

  // ─── Supprime un commentaire ──────────────────────────────────────────────

  async deleteComment(userId: string, commentId: string) {
    const comment = await this.prisma.reviewComment.findUnique({
      where:  { id: commentId },
      select: { userId: true, reviewId: true, parentId: true, replies: { select: { id: true } } },
    });
    if (!comment) throw new NotFoundException('Commentaire introuvable');
    if (comment.userId !== userId) throw new ForbiddenException('Tu ne peux supprimer que tes propres commentaires');

    const replyCount = comment.replies?.length ?? 0;

    await this.prisma.$transaction(async (tx) => {
      // Supprime les replies d'abord (si commentaire top-level)
      if (replyCount > 0) {
        await tx.reviewComment.deleteMany({ where: { parentId: commentId } });
      }
      await tx.reviewComment.delete({ where: { id: commentId } });
      // Décrémente le compteur (commentaire + ses éventuelles replies)
      await tx.review.update({
        where: { id: comment.reviewId },
        data:  { commentCount: { decrement: 1 + replyCount } },
      });
    });

    return { deleted: true };
  }

  // ─── Toggle like sur un commentaire ──────────────────────────────────────

  async toggleLike(userId: string, commentId: string) {
    const comment = await this.prisma.reviewComment.findUnique({
      where: { id: commentId },
      select: { id: true },
    });
    if (!comment) throw new NotFoundException('Commentaire introuvable');

    const existing = await this.prisma.commentLike.findUnique({
      where: { userId_commentId: { userId, commentId } },
    });

    if (existing) {
      await this.prisma.commentLike.delete({ where: { id: existing.id } });
      await this.prisma.reviewComment.update({
        where: { id: commentId },
        data:  { likeCount: { decrement: 1 } },
      });
    } else {
      await this.prisma.commentLike.create({ data: { userId, commentId } });
      await this.prisma.reviewComment.update({
        where: { id: commentId },
        data:  { likeCount: { increment: 1 } },
      });
    }

    const updated = await this.prisma.reviewComment.findUnique({
      where:  { id: commentId },
      select: { likeCount: true },
    });
    return { liked: !existing, count: updated?.likeCount ?? 0 };
  }

  // ─── Signalement ──────────────────────────────────────────────────────────

  async report(
    reporterId: string,
    targetType: 'REVIEW' | 'COMMENT' | 'USER',
    targetId: string,
    reason: string,
  ) {
    if (!reason.trim()) throw new BadRequestException('Le motif est obligatoire');
    await this.prisma.report.create({
      data: { reporterId, targetType, targetId, reason: reason.trim() },
    });
    return { reported: true };
  }
}
