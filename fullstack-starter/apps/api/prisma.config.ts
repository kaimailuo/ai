import 'dotenv/config';
import { defineConfig } from 'prisma/config';

// Prisma CLI 配置：
// - 指定 schema 与 migrations 路径
// - 从环境变量读取主库与 shadow 库连接串
export default defineConfig({
  // 当前项目 schema 放在 src/prisma 下，因此这里显式声明路径。
  schema: 'src/prisma/schema.prisma',
  migrations: {
    // 迁移文件输出目录。
    path: 'src/prisma/migrations',
  },
  datasource: {
    // 主业务数据库连接。
    url: process.env.DATABASE_URL ?? '',
    // migrate dev 使用的 shadow 数据库连接。
    // 配置后可避免临时创建随机 shadow 库导致的权限问题。
    shadowDatabaseUrl: process.env.SHADOW_DATABASE_URL ?? '',
  },
});
