import { Injectable } from '@nestjs/common';

// 根服务：承载最基础的示例业务逻辑。
@Injectable()
export class AppService {
  // 返回默认欢迎语，常用于脚手架初始连通性验证。
  getHello(): string {
    return 'Hello World!';
  }
}
