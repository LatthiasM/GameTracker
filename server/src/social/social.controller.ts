import {
  Controller, Get, Post, Delete, Param, Query, ParseIntPipe,
  UseGuards, Request, HttpCode, HttpStatus, Body,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { SocialService } from './social.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { OptionalJwtGuard } from '../auth/optional-jwt.guard';

@ApiTags('Social')
@Controller('social')
export class SocialController {
  constructor(private readonly social: SocialService) {}

  // ─── Follow / Unfollow ───────────────────────────────────────────────────

  @Post('follow/:username')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Suivre un utilisateur' })
  follow(@Request() req: any, @Param('username') username: string) {
    return this.social.follow(req.user.id, username);
  }

  @Delete('follow/:username')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Ne plus suivre un utilisateur' })
  unfollow(@Request() req: any, @Param('username') username: string) {
    return this.social.unfollow(req.user.id, username);
  }

  @Get('is-following/:username')
  @UseGuards(OptionalJwtGuard)
  @ApiOperation({ summary: 'Vérifie si le user courant suit un profil' })
  isFollowing(@Request() req: any, @Param('username') username: string) {
    return this.social.isFollowing(req.user?.id ?? null, username).then((following) => ({ following }));
  }

  // ─── Listes ──────────────────────────────────────────────────────────────

  @Get('followers/:username')
  @ApiOperation({ summary: 'Liste des followers d\'un utilisateur' })
  getFollowers(@Param('username') username: string) {
    return this.social.getFollowers(username);
  }

  @Get('following/:username')
  @ApiOperation({ summary: 'Liste des abonnements d\'un utilisateur' })
  getFollowing(@Param('username') username: string) {
    return this.social.getFollowing(username);
  }

  @Get('stats/:username')
  @ApiOperation({ summary: 'Compteurs followers/following d\'un utilisateur' })
  getStats(@Param('username') username: string) {
    return this.social.getStats(username);
  }

  // ─── Feed ────────────────────────────────────────────────────────────────

  @Get('feed')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Feed d\'activité personnalisé (users suivis + moi)' })
  getFeed(@Request() req: any, @Query('cursor') cursor?: string) {
    return this.social.getFeed(req.user.id, cursor);
  }

  @Get('feed/global')
  @ApiOperation({ summary: 'Feed global — activité de tous les joueurs publics' })
  getGlobalFeed(@Query('cursor') cursor?: string) {
    return this.social.getGlobalFeed(cursor);
  }

  // ─── Compatibilité ───────────────────────────────────────────────────────

  @Get('compatibility/:username')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Score de compatibilité gaming avec un utilisateur' })
  getCompatibility(@Request() req: any, @Param('username') username: string) {
    return this.social.getCompatibility(req.user.id, username);
  }

  // ─── Blocage ─────────────────────────────────────────────────────────────

  @Post('block/:username')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Bloquer un utilisateur' })
  blockUser(@Request() req: any, @Param('username') username: string) {
    return this.social.blockUser(req.user.id, username);
  }

  @Delete('block/:username')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Débloquer un utilisateur' })
  unblockUser(@Request() req: any, @Param('username') username: string) {
    return this.social.unblockUser(req.user.id, username);
  }

  @Get('block-status/:username')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Statut de blocage mutuel avec un utilisateur' })
  isBlocked(@Request() req: any, @Param('username') username: string) {
    return this.social.isBlocked(req.user.id, username);
  }

  // ─── Trending games ──────────────────────────────────────────────────────

  @Get('trending')
  @ApiOperation({ summary: 'Jeux tendances : algo composite note communauté + interactions récentes' })
  getTrending(@Query('period') period?: string) {
    const p = ['week', 'month', 'all'].includes(period ?? '') ? period as any : 'week';
    return this.social.getTrending(p);
  }

  // ─── Trending reviews ─────────────────────────────────────────────────────

  @Get('trending-reviews')
  @ApiOperation({ summary: 'Reviews les plus likées sur la période' })
  getTrendingReviews(@Query('period') period?: string) {
    const p = ['week', 'month', 'all'].includes(period ?? '') ? period as any : 'week';
    return this.social.getTrendingReviews(p);
  }

  // ─── Tags communautaires ─────────────────────────────────────────────────

  @Get('tags/:gameId')
  @UseGuards(OptionalJwtGuard)
  @ApiOperation({ summary: 'Tags communautaires d\'un jeu' })
  getGameTags(@Param('gameId', ParseIntPipe) gameId: number, @Request() req: any) {
    return this.social.getGameTags(gameId, req.user?.id);
  }

  @Post('tags/:gameId')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Ajouter un tag communautaire sur un jeu' })
  addTag(
    @Param('gameId', ParseIntPipe) gameId: number,
    @Request() req: any,
    @Body('tag') tag: string,
  ) {
    return this.social.addTag(gameId, req.user.id, tag);
  }

  @Delete('tags/:gameId/:tag')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Supprimer un tag que l\'on a posé' })
  removeTag(
    @Param('gameId', ParseIntPipe) gameId: number,
    @Param('tag') tag: string,
    @Request() req: any,
  ) {
    return this.social.removeTag(gameId, req.user.id, tag);
  }
}
