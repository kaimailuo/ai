import { Global, Module } from '@nestjs/common';
import { PrismaService } from './prisma.service';

// 全局 Prisma 模块：避免在每个功能模块重复提供 PrismaService。
@Global()
@Module({
  providers: [PrismaService],
  exports: [PrismaService],
})
export class PrismaModule {}
