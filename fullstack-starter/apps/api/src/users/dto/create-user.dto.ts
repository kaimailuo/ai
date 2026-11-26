import { IsEmail, IsString, Length } from 'class-validator';

// 创建用户 DTO：只描述“入参契约”，不写业务逻辑。
export class CreateUserDto {
  // 用户名要求 2-30 字符，避免过短或超长值进入数据库。
  @IsString()
  @Length(2, 30)
  name!: string;

  // 使用邮箱格式校验，减少脏数据落库。
  @IsEmail()
  email!: string;
}
