import { ApiProperty } from '@nestjs/swagger';
import { IsString, MinLength } from 'class-validator';

export class ChangePasswordDto {
  @ApiProperty({ type: String, minLength: 1, writeOnly: true })
  @IsString()
  @MinLength(1, { message: '请输入当前密码' })
  currentPassword: string;

  @ApiProperty({ type: String, minLength: 6, writeOnly: true })
  @IsString()
  @MinLength(6, { message: '新密码至少 6 个字符' })
  newPassword: string;
}
