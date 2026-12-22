import { ApiProperty } from '@nestjs/swagger';
import { IsString, MinLength } from 'class-validator';

export class LoginDto {
  @ApiProperty({ type: String, minLength: 1 })
  @IsString()
  @MinLength(1, { message: '请输入用户名' })
  username: string;

  @ApiProperty({ type: String, minLength: 1, writeOnly: true })
  @IsString()
  @MinLength(1, { message: '请输入密码' })
  password: string;
}
