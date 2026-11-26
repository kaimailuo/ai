import { Controller, Get } from '@nestjs/common';
import { HealthService } from './health.service';

// 暴露 /health 接口，供前端、监控系统或网关探活。
@Controller('health')
export class HealthController {
  constructor(private readonly healthService: HealthService) {}

  // 只做路由转发，具体探活细节下沉到 service。
  @Get()
  check() {
    return this.healthService.check();
  }
}
