import {
  Controller, Get, Post, Delete, Body, Param, Query,
  UseGuards, Request, HttpCode, HttpStatus,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { CommentsService } from './comments.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { OptionalJwtGuard } from '../auth/optional-jwt.guard';

@ApiTags('Comments')
@Controller('comments')
export class CommentsController {
  constructor(private readonly comments: CommentsService) {}

  // ─── Lister les commentaires d'une review ────────────────────────────────

  @Get('review/:reviewId')
  @UseGuards(OptionalJwtGuard)
  @ApiOperation({ summary: 'Commentaires d\'une review (avec replies)' })
  getComments(@Request() req: any, @Param('reviewId') reviewId: string) {
    return this.comments.getComments(reviewId, req.user?.id ?? undefined);
  }

  // ─── Ajouter un commentaire ───────────────────────────────────────────────

  @Post('review/:reviewId')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Ajouter un commentaire sur une review' })
  addComment(
    @Request() req: any,
    @Param('reviewId') reviewId: string,
    @Body() body: { body: string; parentId?: string },
  ) {
    return this.comments.addComment(req.user.id, reviewId, body.body, body.parentId);
  }

  // ─── Supprimer un commentaire ─────────────────────────────────────────────

  @Delete(':commentId')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Supprimer son commentaire' })
  deleteComment(@Request() req: any, @Param('commentId') commentId: string) {
    return this.comments.deleteComment(req.user.id, commentId);
  }

  // ─── Liker / Unliker un commentaire ──────────────────────────────────────

  @Post(':commentId/like')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Toggle like sur un commentaire' })
  toggleLike(@Request() req: any, @Param('commentId') commentId: string) {
    return this.comments.toggleLike(req.user.id, commentId);
  }

  // ─── Signaler un contenu ──────────────────────────────────────────────────

  @Post('report')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Signaler une review, un commentaire ou un utilisateur' })
  report(
    @Request() req: any,
    @Body() body: { targetType: 'REVIEW' | 'COMMENT' | 'USER'; targetId: string; reason: string },
  ) {
    return this.comments.report(req.user.id, body.targetType, body.targetId, body.reason);
  }
}
