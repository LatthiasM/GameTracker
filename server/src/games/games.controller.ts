import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  Query,
} from '@nestjs/common';
import { GamesService } from './games.service';
import { ApiTags, ApiOperation } from '@nestjs/swagger';

@ApiTags('Games') // Pour que ça soit bien rangé dans Swagger
@Controller('games')
export class GamesController {
  constructor(private readonly gamesService: GamesService) {}

  @Get('search')
  @ApiOperation({ summary: 'Chercher un jeu sur IGDB (Ex: Zelda)' })
  search(@Query('query') query: string) {
    return this.gamesService.search(query);
  }

  // Routes par défaut (on les garde pour plus tard)
  @Post()
  create(@Body() createGameDto: any) {
    return this.gamesService.create(createGameDto);
  }

  @Get()
  findAll() {
    return this.gamesService.findAll();
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.gamesService.findOne(+id);
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() updateGameDto: any) {
    return this.gamesService.update(+id, updateGameDto);
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.gamesService.remove(+id);
  }
}
