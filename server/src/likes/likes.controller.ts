import { Controller, Post, Get, Param, Body, Request, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { LikesService } from './likes.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { OptionalJwtGuard } from '../auth/optional-jwt.guard';

@ApiTags('Likes')
@Controller('likes')
export class LikesController {
  constructor(private readonly likes: LikesService) {}

  @Post('review/:reviewId')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Liker / unliker une review (toggle)' })
  toggleReview(@Param('reviewId') reviewId: string, @Request() req: any) {
    return this.likes.toggleReviewLike(req.user.id, reviewId);
  }

  @Post('list/:listId')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Liker / unliker une liste (toggle)' })
  toggleList(@Param('listId') listId: string, @Request() req: any) {
    return this.likes.toggleListLike(req.user.id, listId);
  }

  @Post('reviews/status')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Statuts like pour un batch de reviews (body: { reviewIds })' })
  reviewStatus(@Request() req: any, @Body() body: { reviewIds: string[] }) {
    return this.likes.getReviewLikeStatus(req.user.id, body.reviewIds ?? []);
  }

  @Get('list/:listId/status')
  @UseGuards(OptionalJwtGuard)
  @ApiOperation({ summary: 'Statut like pour une liste' })
  listStatus(@Param('listId') listId: string, @Request() req: any) {
    return this.likes.getListLikeStatus(req.user?.id ?? null, listId);
  }

  @Get('review/:reviewId/likers')
  @ApiOperation({ summary: 'Liste des utilisateurs qui ont liké une review (max 20)' })
  reviewLikers(@Param('reviewId') reviewId: string) {
    return this.likes.getReviewLikers(reviewId);
  }
}
