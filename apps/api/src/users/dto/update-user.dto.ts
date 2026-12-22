import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsIn,
  ValidateIf,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';
import { USER_ROLES, type UserRole } from '@admin-lab/shared';

// 用户名作为登录标识不可修改；password 留空表示不改密码
export class UpdateUserDto {
  @ApiPropertyOptional({ type: String, minLength: 1, maxLength: 30 })
  @ValidateIf((_object, value) => value !== undefined)
  @IsString()
  @MinLength(1, { message: '姓名不能为空' })
  @MaxLength(30, { message: '姓名最多 30 个字符' })
  name?: string;

  @ApiPropertyOptional({ enum: USER_ROLES, enumName: 'UserRole' })
  @ValidateIf((_object, value) => value !== undefined)
  @IsIn(USER_ROLES, { message: '角色不合法' })
  role?: UserRole;

  @ApiPropertyOptional({ type: String, minLength: 6, writeOnly: true })
  @ValidateIf((_object, value) => value !== undefined)
  @IsString()
  @MinLength(6, { message: '密码至少 6 个字符' })
  password?: string;
}
