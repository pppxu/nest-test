import {
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';
import { USER_ROLES, UserRole } from '../user.model';

// 用户名作为登录标识不可修改；password 留空表示不改密码
export class UpdateUserDto {
  @IsOptional()
  @IsString()
  @MinLength(1, { message: '姓名不能为空' })
  @MaxLength(30, { message: '姓名最多 30 个字符' })
  name?: string;

  @IsOptional()
  @IsIn(USER_ROLES, { message: '角色不合法' })
  role?: UserRole;

  @IsOptional()
  @IsString()
  @MinLength(6, { message: '密码至少 6 个字符' })
  password?: string;
}
