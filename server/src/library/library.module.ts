import { Module } from '@nestjs/common';
import { LibraryService } from './library.service';
import { LibraryController } from './library.controller';
import { PrismaService } from '../prisma.service';
import { GamificationModule } from '../gamification/gamification.module';
import { SocialModule } from '../social/social.module';

@Module({
  imports:     [GamificationModule, SocialModule],
  providers:   [LibraryService, PrismaService],
  controllers: [LibraryController],
})
export class LibraryModule {}
