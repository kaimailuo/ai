import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { Observable, map } from 'rxjs';

// 统一成功响应结构：前端永远按这个结构读数据。
type ApiSuccessResponse<T> = {
  code: number;
  message: string;
  data: T;
  timestamp: string;
};

@Injectable()
export class ResponseInterceptor<T> implements NestInterceptor<
  T,
  ApiSuccessResponse<T>
> {
  intercept(
    _context: ExecutionContext,
    next: CallHandler<T>,
  ): Observable<ApiSuccessResponse<T>> {
    return next.handle().pipe(
      map((data) => ({
        // 业务成功统一 code=0，和 HTTP 状态码解耦。
        code: 0,
        message: 'ok',
        data,
        // 统一返回时间，便于排查时序问题。
        timestamp: new Date().toISOString(),
      })),
    );
  }
}
