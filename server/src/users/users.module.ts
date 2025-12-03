import { Module } from '@nestjs/common';
import { UsersService } from './users.service';
import { UsersController } from './users.controller';
import { PrismaService } from '../prisma.service'; // <-- Import important

@Module({
  controllers: [UsersController],
  providers: [UsersService, PrismaService], // <-- Ajoute-le ici
})
export class UsersModule {}
