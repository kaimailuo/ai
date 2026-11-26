import { Module } from '@nestjs/common';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { HealthModule } from './health/health.module';
import { PrismaModule } from './prisma/prisma.module';
import { UsersModule } from './users/users.module';
import { AuthModule } from './auth/auth.module';

// 根模块负责组合所有功能模块。
// 这里不写业务逻辑，只做依赖装配。
@Module({
  // PrismaModule 虽然是 @Global，但保留在 imports 中更直观。
  imports: [PrismaModule, HealthModule, UsersModule, AuthModule],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
