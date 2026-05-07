import { Module } from '@nestjs/common';
import { GamesService } from './games.service';
import { GamesController } from './games.controller';
import { PrismaService } from '../prisma.service';
import { GamificationModule } from '../gamification/gamification.module';
import { SocialModule } from '../social/social.module';

@Module({
  imports:     [GamificationModule, SocialModule],
  controllers: [GamesController],
  providers:   [GamesService, PrismaService],
})
export class GamesModule {}
