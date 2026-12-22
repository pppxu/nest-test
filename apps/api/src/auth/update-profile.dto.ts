import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsString, MaxLength, MinLength } from 'class-validator';

export class UpdateProfileDto {
  @ApiProperty({ type: String, minLength: 1, maxLength: 30, description: '姓名，去除首尾空白后校验' })
  @Transform(({ value }: { value: unknown }) => typeof value === 'string' ? value.trim() : value)
  @IsString()
  @MinLength(1, { message: '请输入姓名' })
  @MaxLength(30, { message: '姓名最多 30 个字符' })
  name: string;
}
