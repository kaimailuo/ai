import { IsEmail, IsString, Length } from 'class-validator';

// 登录 DTO：邮箱 + 密码。
export class LoginDto {
  @IsEmail()
  email!: string;

  @IsString()
  @Length(8, 64)
  password!: string;
}
