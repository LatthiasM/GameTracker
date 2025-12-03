// server/src/users/users.service.ts
import { Injectable } from '@nestjs/common';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { PrismaService } from '../prisma.service'; // <-- On importe notre pont

@Injectable()
export class UsersService {
  // On injecte le service Prisma dans le constructeur
  constructor(private prisma: PrismaService) {}

  // CRÉER UN UTILISATEUR
  async create(createUserDto: CreateUserDto) {
    return this.prisma.user.create({
      data: {
        email: createUserDto.email,
        username: createUserDto.username,
        password: createUserDto.password, // TODO: Plus tard, on cryptera ce mot de passe !
      },
    });
  }

  // RECUPERER TOUS LES UTILISATEURS
  findAll() {
    return this.prisma.user.findMany();
  }

  findOne(id: number) {
    return `This action returns a #${id} user`;
  }

  update(id: number, updateUserDto: UpdateUserDto) {
    return `This action updates a #${id} user`;
  }

  remove(id: number) {
    return `This action removes a #${id} user`;
  }
}
