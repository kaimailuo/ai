import { Module } from '@nestjs/common';
import { HealthController } from './health.controller';
import { HealthService } from './health.service';

// Health 模块：只负责健康检查相关路由与探活逻辑。
@Module({
  controllers: [HealthController],
  providers: [HealthService],
})
export class HealthModule {}
