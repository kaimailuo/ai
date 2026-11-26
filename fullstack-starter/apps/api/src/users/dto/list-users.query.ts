import { Type } from 'class-transformer';
import { IsInt, IsOptional, Max, Min } from 'class-validator';

// 分页查询 DTO：统一处理 page / pageSize 的类型转换与边界校验。
export class ListUsersQueryDto {
  // 可选参数，不传时默认第 1 页。
  @IsOptional()
  // query 默认是字符串，这里转成 number 供后续分页计算。
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page = 1;

  // 可选参数，不传时默认每页 10 条。
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  // 限制单页上限，避免一次查询过大拖慢接口。
  @Max(50)
  pageSize = 10;
}
