import { Injectable } from '@nestjs/common';
import { HttpStatus } from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import type {
  Prisma,
  User as UserRow,
} from '../generated/prisma/client';
import { ApiException } from '../common/api-exception';
import { ERROR_CODES } from '@admin-lab/shared';
import { PrismaService } from '../prisma/prisma.service';
import { CreateUserDto } from './dto/create-user.dto';
import { ListUsersQueryDto } from './dto/list-users-query.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import {
  PaginatedUsers,
  PublicUser,
  User,
  UserRole,
  UserStats,
} from './user.model';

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

  async findAll(query: ListUsersQueryDto): Promise<PaginatedUsers> {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 10;
    const keyword = query.search?.trim();

    const where: Prisma.UserWhereInput = {
      ...(query.role ? { role: query.role } : {}),
      ...(keyword
        ? {
            OR: [
              { username: { contains: keyword } },
              { name: { contains: keyword } },
            ],
          }
        : {}),
    };

    const [users, total] = await Promise.all([
      this.prisma.user.findMany({
        where,
        orderBy: { id: 'asc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.user.count({ where }),
    ]);

    return {
      items: users.map((user) => this.toPublic(this.fromRow(user))),
      total,
      page,
      pageSize,
    };
  }

  // 仪表盘用：一次 groupBy 拿到各角色数量，替代前端多次分页查询
  async stats(): Promise<UserStats> {
    const groups = await this.prisma.user.groupBy({
      by: ['role'],
      _count: { _all: true },
    });
    const result: UserStats = { total: 0, admin: 0, editor: 0, viewer: 0 };
    for (const group of groups) {
      const count = group._count._all;
      result.total += count;
      if (group.role === 'admin' || group.role === 'editor' || group.role === 'viewer') {
        result[group.role] = count;
      }
    }
    return result;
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
      throw new ApiException(
        ERROR_CODES.USERNAME_TAKEN,
        '用户名已存在',
        HttpStatus.CONFLICT,
      );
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

  async update(id: number, dto: UpdateUserDto): Promise<PublicUser> {
    const user = await this.findById(id);
    if (!user) {
      throw new ApiException(
        ERROR_CODES.USER_NOT_FOUND,
        '用户不存在',
        HttpStatus.NOT_FOUND,
      );
    }
    if (dto.role && user.username === 'admin' && dto.role !== 'admin') {
      throw new ApiException(
        ERROR_CODES.ADMIN_PROTECTED,
        '内置管理员不可修改角色',
        HttpStatus.BAD_REQUEST,
      );
    }
    const data: Prisma.UserUpdateInput = {};
    if (dto.name !== undefined) {
      data.name = dto.name;
    }
    if (dto.role !== undefined) {
      data.role = dto.role;
    }
    if (dto.password) {
      data.passwordHash = bcrypt.hashSync(dto.password, 10);
    }
    const updated = await this.prisma.$transaction(async (tx) => {
      const updatedUser = await tx.user.update({ where: { id }, data });
      // 密码变化与所有会话撤销必须同事务提交，不能留下可继续刷新的旧凭据。
      if (dto.password) {
        await tx.authSession.updateMany({
          where: { userId: id, revokedAt: null },
          data: { revokedAt: new Date() },
        });
      }
      return updatedUser;
    });
    return this.toPublic(this.fromRow(updated));
  }

  async remove(id: number): Promise<void> {
    const user = await this.findById(id);
    if (!user) {
      throw new ApiException(
        ERROR_CODES.USER_NOT_FOUND,
        '用户不存在',
        HttpStatus.NOT_FOUND,
      );
    }
    if (user.username === 'admin') {
      throw new ApiException(
        ERROR_CODES.ADMIN_PROTECTED,
        '内置管理员不可删除',
        HttpStatus.BAD_REQUEST,
      );
    }
    await this.prisma.user.delete({ where: { id } });
  }
}
