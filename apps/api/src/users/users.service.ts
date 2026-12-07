import {
  ConflictException,
  Injectable,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import { CreateUserDto } from './dto/create-user.dto';
import { PublicUser, User, UserRole } from './user.model';

@Injectable()
export class UsersService {
  private users: User[] = [];
  private nextId = 1;

  constructor() {
    this.seed('admin', '管理员', 'admin123', 'admin');
    this.seed('editor', '编辑小张', 'demo123', 'editor');
    this.seed('viewer', '访客小李', 'demo123', 'viewer');
  }

  private seed(username: string, name: string, password: string, role: UserRole) {
    this.users.push({
      id: this.nextId++,
      username,
      name,
      role,
      passwordHash: bcrypt.hashSync(password, 10),
      createdAt: new Date().toISOString(),
    });
  }

  findAll(): PublicUser[] {
    return this.users.map((user) => this.toPublic(user));
  }

  findByUsername(username: string): User | undefined {
    return this.users.find((user) => user.username === username);
  }

  findById(id: number): User | undefined {
    return this.users.find((user) => user.id === id);
  }

  toPublic(user: User): PublicUser {
    const { passwordHash, ...rest } = user;
    return rest;
  }

  create(dto: CreateUserDto): PublicUser {
    if (this.findByUsername(dto.username)) {
      throw new ConflictException('用户名已存在');
    }
    const user: User = {
      id: this.nextId++,
      username: dto.username,
      name: dto.name,
      role: dto.role ?? 'viewer',
      passwordHash: bcrypt.hashSync(dto.password, 10),
      createdAt: new Date().toISOString(),
    };
    this.users.push(user);
    return this.toPublic(user);
  }

  remove(id: number): void {
    const index = this.users.findIndex((user) => user.id === id);
    if (index === -1) {
      throw new NotFoundException('用户不存在');
    }
    if (this.users[index].username === 'admin') {
      throw new BadRequestException('内置管理员不可删除');
    }
    this.users.splice(index, 1);
  }
}
