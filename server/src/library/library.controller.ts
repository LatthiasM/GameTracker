import { Controller, Get, Patch, Delete, Post, Param, Body, UseGuards, Request } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { LibraryService } from './library.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';

@ApiTags('Library')
@Controller('library')
export class LibraryController {
  constructor(private readonly libraryService: LibraryService) {}

  @Get('me')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Ma bibliothèque complète avec stats' })
  getMyLibrary(@Request() req: any) {
    return this.libraryService.getLibrary(req.user.id);
  }

  // ⚠️ Doit être déclaré AVANT user/:username pour ne pas être capturé
  @Get('me/ids')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Map gameId→entryId légère (pour la homepage)' })
  getMyGameIds(@Request() req: any) {
    return this.libraryService.getGameIds(req.user.id);
  }

  @Get('me/stats')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Stats légères sans entrées (pour la NavBar)' })
  getMyStats(@Request() req: any) {
    return this.libraryService.getStats(req.user.id);
  }

  @Get('me/detailed-stats')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Stats enrichies pour la page stats (charts, heatmap…)' })
  getMyDetailedStats(@Request() req: any) {
    return this.libraryService.getDetailedStats(req.user.id);
  }

  @Patch('entry/:id')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Modifier statut/note/temps/speedrun d\'une entrée' })
  updateEntry(
    @Request() req: any,
    @Param('id') id: string,
    @Body() body: {
      status?: string;
      playTime?: number;
      rating?: number | null;
      notes?: string | null;
      isFavorite?: boolean;
      speedrunPB?: number | null;
      ownedPlatform?: string | null;
    },
  ) {
    return this.libraryService.updateEntry(req.user.id, id, body);
  }

  @Patch('bulk')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Modifier le statut de plusieurs entrées en même temps' })
  updateBulk(
    @Request() req: any,
    @Body() body: { entryIds: string[]; status: string },
  ) {
    return this.libraryService.updateBulkStatus(req.user.id, body.entryIds, body.status);
  }

  @Delete('entry/:id')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Retirer un jeu de sa collection' })
  removeEntry(@Request() req: any, @Param('id') id: string) {
    return this.libraryService.removeFromLibrary(req.user.id, id);
  }

  @Get('user/:username')
  @ApiOperation({ summary: 'Bibliothèque publique d\'un utilisateur' })
  getPublicLibrary(@Param('username') username: string) {
    return this.libraryService.getPublicLibrary(username);
  }

  @Post('import/steam')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Importer la bibliothèque Steam (SteamID64 ou URL vanity)' })
  importSteam(
    @Request() req: any,
    @Body() body: { steamInput: string },
  ) {
    return this.libraryService.importFromSteam(req.user.id, body.steamInput);
  }

  @Post('import/csv')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Importer depuis un CSV (titre, statut, note, heures…)' })
  importCsv(
    @Request() req: any,
    @Body() body: { games: Array<{ title: string; status?: string; rating?: number | null; playTime?: number }> },
  ) {
    return this.libraryService.importFromCsv(req.user.id, body.games);
  }
}
