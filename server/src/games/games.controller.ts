import { Controller, Get, Post, Body, Param, Query, UseGuards, Request } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { GamesService } from './games.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { OptionalJwtGuard } from '../auth/optional-jwt.guard';

@ApiTags('Games')
@Controller('games')
export class GamesController {
  constructor(private readonly gamesService: GamesService) {}

  @Get('home')
  @ApiOperation({ summary: 'Données homepage : sorties récentes, tendances, top noté, classiques' })
  getHomeData() {
    return this.gamesService.getHomeData();
  }

  @Get('search')
  @ApiOperation({ summary: 'Chercher un jeu sur IGDB' })
  search(@Query('query') query?: string, @Query('platforms') platforms?: string) {
    const platformIds = platforms
      ? platforms.split(',').map(Number).filter((n) => !isNaN(n) && n > 0)
      : [];
    return this.gamesService.search(query ?? '', platformIds);
  }

  @Post('add')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Ajouter un jeu à sa collection' })
  addToCollection(@Request() req: any, @Body() body: { game: any; status?: string }) {
    return this.gamesService.addToCollection(req.user.id, body.game, body.status);
  }

  @Get(':id/reviews')
  @ApiOperation({ summary: "Reviews d'un jeu" })
  getReviews(@Param('id') id: string) {
    return this.gamesService.getReviews(+id);
  }

  @Post(':id/reviews')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Poster ou modifier sa review' })
  upsertReview(
    @Request() req: any,
    @Param('id') id: string,
    @Body() body: { rating: number; body?: string; hasSpoiler?: boolean },
  ) {
    return this.gamesService.upsertReview(req.user.id, +id, body.rating, body.body || null, body.hasSpoiler || false);
  }

  @Get('suggest')
  @ApiOperation({ summary: 'Autocomplete — top 6 jeux correspondants' })
  suggest(@Query('query') query: string) {
    return this.gamesService.suggest(query || '');
  }

  @Get('for-you')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Sections personnalisées selon la bibliothèque utilisateur' })
  getForYou(@Request() req: any) {
    return this.gamesService.getPersonalizedSections(req.user.id);
  }

  @Get(':id/stats')
  @ApiOperation({ summary: 'Stats communauté Gametracker pour un jeu' })
  getGameStats(@Param('id') id: string) {
    return this.gamesService.getGameStats(+id);
  }

  @Get(':id/friends')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Amis qui ont joué à ce jeu (parmi les abonnements)' })
  getFriendsWhoPlayed(@Request() req: any, @Param('id') id: string) {
    return this.gamesService.getFriendsWhoPlayed(req.user.id, +id);
  }

  // ⚠️ Cette route doit rester EN DERNIER pour ne pas capturer "home", "search", "add"
  @Get(':id')
  @ApiOperation({ summary: "Détail complet d'un jeu (IGDB + DB)" })
  getById(@Param('id') id: string) {
    return this.gamesService.getById(+id);
  }
}
