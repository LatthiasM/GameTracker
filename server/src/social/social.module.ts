import { Module } from '@nestjs/common';
import { SocialService } from './social.service';
import { SocialController } from './social.controller';
import { PrismaService } from '../prisma.service';
import { NotificationsModule } from '../notifications/notifications.module';

@Module({
  imports:     [NotificationsModule],
  providers:   [SocialService, PrismaService],
  controllers: [SocialController],
  exports:     [SocialService],
})
export class SocialModule {}
