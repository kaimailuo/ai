import { IsEmail, IsString, Length } from 'class-validator';

// 注册 DTO：定义注册接口的入参契约与校验规则。
export class RegisterDto {
  @IsString()
  @Length(2, 30)
  name!: string;

  @IsEmail()
  email!: string;

  // 密码长度先控制在 8-64，后续可加复杂度规则。
  @IsString()
  @Length(8, 64)
  password!: string;
}
