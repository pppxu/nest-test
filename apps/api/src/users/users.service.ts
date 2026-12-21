import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import type { User as UserRow } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CreateUserDto } from './dto/create-user.dto';
import { PublicUser, User, UserRole } from './user.model';

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  // SQLite 没有枚举类型，role 在库里是 string，这里收口为 UserRole
  private fromRow(row: UserRow): User {
    return { ...row, role: row.role as UserRole };
  }

  toPublic(user: User): PublicUser {
    const { passwordHash, ...rest } = user;
    return rest;
  }

  async findAll(): Promise<PublicUser[]> {
    const users = await this.prisma.user.findMany({ orderBy: { id: 'asc' } });
    return users.map((user) => this.toPublic(this.fromRow(user)));
  }

  async findByUsername(username: string): Promise<User | null> {
    const user = await this.prisma.user.findUnique({ where: { username } });
    return user ? this.fromRow(user) : null;
  }

  async findById(id: number): Promise<User | null> {
    const user = await this.prisma.user.findUnique({ where: { id } });
    return user ? this.fromRow(user) : null;
  }

  async create(dto: CreateUserDto): Promise<PublicUser> {
    if (await this.findByUsername(dto.username)) {
      throw new ConflictException('用户名已存在');
    }
    const user = await this.prisma.user.create({
      data: {
        username: dto.username,
        name: dto.name,
        role: dto.role ?? 'viewer',
        passwordHash: bcrypt.hashSync(dto.password, 10),
      },
    });
    return this.toPublic(this.fromRow(user));
  }

  async remove(id: number): Promise<void> {
    const user = await this.findById(id);
    if (!user) {
      throw new NotFoundException('用户不存在');
    }
    if (user.username === 'admin') {
      throw new BadRequestException('内置管理员不可删除');
    }
    await this.prisma.user.delete({ where: { id } });
  }
}
