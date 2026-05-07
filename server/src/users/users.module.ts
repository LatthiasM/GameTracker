import { Module } from '@nestjs/common';
import { UsersService } from './users.service';
import { UsersController } from './users.controller';
import { PrismaService } from '../prisma.service';
import { GamificationModule } from '../gamification/gamification.module';
import { NotificationsModule } from '../notifications/notifications.module';

@Module({
  imports:     [GamificationModule, NotificationsModule],
  controllers: [UsersController],
  providers:   [UsersService, PrismaService],
})
export class UsersModule {}
