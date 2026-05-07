import {
  Controller, Get, Post, Patch, Delete,
  Param, Body, Query, Request, UseGuards, HttpCode, HttpStatus,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { ListsService } from './lists.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { OptionalJwtGuard } from '../auth/optional-jwt.guard';

@ApiTags('Lists')
@Controller('lists')
export class ListsController {
  constructor(private readonly lists: ListsService) {}

  // ─── Exploration publique ────────────────────────────────────────────────────

  @Get('explore')
  @ApiOperation({ summary: 'Explorer les listes publiques (optionnel: ?q=terme)' })
  explore(@Query('q') q?: string) {
    return this.lists.explore(q);
  }

  // ─── Mes listes ──────────────────────────────────────────────────────────────

  @Post()
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Créer une liste custom' })
  create(
    @Request() req: any,
    @Body() body: { title: string; description?: string; isPublic?: boolean },
  ) {
    return this.lists.create(req.user.id, body.title, body.description, body.isPublic ?? true);
  }

  @Get('me')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Mes listes (toutes, publiques + privées)' })
  findMyLists(@Request() req: any) {
    return this.lists.findMyLists(req.user.id);
  }

  @Get('me/game/:gameId')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Listes de l\'utilisateur qui contiennent un jeu donné' })
  getListsForGame(@Request() req: any, @Param('gameId') gameId: string) {
    return this.lists.getListsForGame(req.user.id, Number(gameId));
  }

  // ─── Listes publiques d'un utilisateur ───────────────────────────────────────

  @Get('user/:username')
  @ApiOperation({ summary: 'Listes publiques d\'un utilisateur' })
  findPublicLists(@Param('username') username: string) {
    return this.lists.findPublicLists(username);
  }

  // ─── Détail d'une liste ───────────────────────────────────────────────────────

  @Get(':id')
  @UseGuards(OptionalJwtGuard)
  @ApiOperation({ summary: 'Détail d\'une liste (avec items)' })
  findOne(@Param('id') id: string, @Request() req: any) {
    return this.lists.findOne(id, req.user?.id ?? null);
  }

  // ─── Modification ─────────────────────────────────────────────────────────────

  @Patch(':id')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Modifier titre / description / visibilité' })
  update(
    @Param('id') id: string,
    @Request() req: any,
    @Body() body: { title?: string; description?: string; isPublic?: boolean },
  ) {
    return this.lists.update(id, req.user.id, body);
  }

  @Delete(':id')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Supprimer une liste' })
  remove(@Param('id') id: string, @Request() req: any) {
    return this.lists.remove(id, req.user.id);
  }

  // ─── Items ────────────────────────────────────────────────────────────────────

  @Post(':id/items')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Ajouter un jeu à la liste' })
  addItem(
    @Param('id') id: string,
    @Request() req: any,
    @Body() body: { gameId: number; note?: string },
  ) {
    return this.lists.addItem(id, req.user.id, body.gameId, body.note);
  }

  @Delete(':id/items/:gameId')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Retirer un jeu de la liste' })
  removeItem(
    @Param('id') id: string,
    @Param('gameId') gameId: string,
    @Request() req: any,
  ) {
    return this.lists.removeItem(id, req.user.id, Number(gameId));
  }

  @Patch(':id/items/:gameId/note')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Modifier la note d\'un item' })
  updateItemNote(
    @Param('id') id: string,
    @Param('gameId') gameId: string,
    @Request() req: any,
    @Body() body: { note: string },
  ) {
    return this.lists.updateItemNote(id, req.user.id, Number(gameId), body.note);
  }

  @Patch(':id/reorder')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Réordonner les items (array de gameIds dans l\'ordre voulu)' })
  reorder(
    @Param('id') id: string,
    @Request() req: any,
    @Body() body: { orderedGameIds: number[] },
  ) {
    return this.lists.reorder(id, req.user.id, body.orderedGameIds);
  }
}
