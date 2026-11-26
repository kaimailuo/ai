import { Controller, Get } from '@nestjs/common';
import { AppService } from './app.service';

// 根控制器：保留默认示例接口，便于快速验证服务已启动。
@Controller()
export class AppController {
  constructor(private readonly appService: AppService) {}

  // GET / -> 返回欢迎文本。
  @Get()
  getHello(): string {
    return this.appService.getHello();
  }
}
