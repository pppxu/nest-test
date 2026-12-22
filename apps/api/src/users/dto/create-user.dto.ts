import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsString, MinLength, ValidateIf } from 'class-validator';
import { USER_ROLES, type UserRole } from '@admin-lab/shared';

export class CreateUserDto {
  @ApiProperty({ type: String, minLength: 3 })
  @IsString()
  @MinLength(3, { message: '用户名至少 3 个字符' })
  username: string;

  @ApiProperty({ type: String, minLength: 1 })
  @IsString()
  @MinLength(1, { message: '姓名不能为空' })
  name: string;

  @ApiProperty({ type: String, minLength: 6, writeOnly: true })
  @IsString()
  @MinLength(6, { message: '密码至少 6 个字符' })
  password: string;

  @ApiPropertyOptional({ enum: USER_ROLES, enumName: 'UserRole', default: 'viewer' })
  @ValidateIf((_object, value) => value !== undefined)
  @IsIn(USER_ROLES, { message: '角色不合法' })
  role?: UserRole;
}
