import { Module } from '@nestjs/common';
import { GamificationService } from './gamification.service';
import { PrismaService } from '../prisma.service';
import { SocialModule } from '../social/social.module';
import { NotificationsModule } from '../notifications/notifications.module';

@Module({
  imports:   [SocialModule, NotificationsModule],
  providers: [GamificationService, PrismaService],
  exports:   [GamificationService],
})
export class GamificationModule {}
