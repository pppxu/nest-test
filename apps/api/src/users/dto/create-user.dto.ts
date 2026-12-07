import { IsIn, IsOptional, IsString, MinLength } from 'class-validator';
import { UserRole } from '../user.model';

export class CreateUserDto {
  @IsString()
  @MinLength(3, { message: '用户名至少 3 个字符' })
  username: string;

  @IsString()
  @MinLength(1, { message: '姓名不能为空' })
  name: string;

  @IsString()
  @MinLength(6, { message: '密码至少 6 个字符' })
  password: string;

  @IsOptional()
  @IsIn(['admin', 'editor', 'viewer'], { message: '角色不合法' })
  role?: UserRole;
}
