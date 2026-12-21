import { Injectable } from '@nestjs/common';
import { HttpStatus } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { ApiException } from '../common/api-exception';
import { ERROR_CODES } from '../common/error-codes';
import { PublicUser } from '../users/user.model';
import { UsersService } from '../users/users.service';
import { JwtPayload } from './jwt-payload';
import { LoginDto } from './login.dto';

export interface LoginResult {
  accessToken: string;
  user: PublicUser;
}

@Injectable()
export class AuthService {
  constructor(
    private readonly usersService: UsersService,
    private readonly jwtService: JwtService,
  ) {}

  async login(dto: LoginDto): Promise<LoginResult> {
    const user = await this.usersService.findByUsername(dto.username);
    if (!user || !bcrypt.compareSync(dto.password, user.passwordHash)) {
      throw new ApiException(
        ERROR_CODES.INVALID_CREDENTIALS,
        '用户名或密码错误',
        HttpStatus.UNAUTHORIZED,
      );
    }
    const payload: JwtPayload = {
      sub: user.id,
      username: user.username,
      role: user.role,
    };
    return {
      accessToken: await this.jwtService.signAsync(payload),
      user: this.usersService.toPublic(user),
    };
  }

  async getProfile(userId: number): Promise<PublicUser> {
    const user = await this.usersService.findById(userId);
    if (!user) {
      throw new ApiException(
        ERROR_CODES.USER_NOT_FOUND,
        '用户不存在',
        HttpStatus.NOT_FOUND,
      );
    }
    return this.usersService.toPublic(user);
  }
}
