import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaMariaDb } from '@prisma/adapter-mariadb';
import { PrismaClient } from '@prisma/client';
// PrismaService：统一管理 PrismaClient 生命周期 + 运行时连接适配器
@Injectable()
export class PrismaService
  extends PrismaClient
  implements OnModuleInit, OnModuleDestroy
{
  constructor() {
    // Prisma 7 运行时必须显式提供连接方式（adapter / accelerateUrl）
    const databaseUrl = process.env.DATABASE_URL;
    if (!databaseUrl) {
      throw new Error('DATABASE_URL 未配置，无法初始化 PrismaClient');
    }
    // 把 mysql://user:pass@host:port/db 解析成 adapter 所需字段
    const url = new URL(databaseUrl);
    const database = url.pathname.replace(/^\//, '');
    const adapter = new PrismaMariaDb({
      host: url.hostname,
      port: Number(url.port || 3306),
      user: decodeURIComponent(url.username),
      password: decodeURIComponent(url.password),
      database,
    });
    // 把 adapter 传给 PrismaClient，解决“non-empty PrismaClientOptions”报错
    super({ adapter });
  }
  // Nest 模块初始化时建立连接
  async onModuleInit(): Promise<void> {
    await this.$connect();
  }
  // 应用关闭时释放连接
  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }
}
