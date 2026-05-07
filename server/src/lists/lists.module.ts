import { Module } from '@nestjs/common';
import { ListsService } from './lists.service';
import { ListsController } from './lists.controller';
import { PrismaService } from '../prisma.service';
import { SocialModule } from '../social/social.module';

@Module({
  imports: [SocialModule],
  controllers: [ListsController],
  providers: [ListsService, PrismaService],
  exports: [ListsService],
})
export class ListsModule {}
