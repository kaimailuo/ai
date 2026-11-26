import { IsString, Length } from 'class-validator';
// 刷新/登出 DTO：统一接收 refreshToken。
export class RefreshTokenDto {
  // token 通常较长，这里给一个宽松但合理的长度范围。
  @IsString()
  @Length(10, 4000)
  refreshToken!: string;
}
