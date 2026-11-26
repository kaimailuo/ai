import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { config as loadEnv } from 'dotenv';
import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { HttpExceptionFilter } from './common/filters/http-exception.filter';
import { ResponseInterceptor } from './common/interceptors/response.interceptor';

// Nest 运行时不会自动加载 apps/api/.env，这里手动加载。
// 兼容两种启动方式：
// 1) 在 apps/api 目录启动（.env 在当前目录）
// 2) 在仓库根目录通过 --filter 启动（.env 在 apps/api/.env）
const envCandidates = [
  resolve(process.cwd(), '.env'),
  resolve(process.cwd(), 'apps/api/.env'),
];

for (const envPath of envCandidates) {
  if (existsSync(envPath)) {
    loadEnv({ path: envPath });
    break;
  }
}

// 允许本地来源（localhost / 127.0.0.1）并支持任意端口，
// 方便前端开发服务器端口变化时无需改后端配置。
function isLocalOrigin(origin: string): boolean {
  return /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
}

// CORS 回调函数签名：err 为 null 表示放行。
type CorsCallback = (err: Error | null, allow?: boolean) => void;

// 动态 CORS 策略：
// 1) 无 Origin（curl/Postman/同源）放行；
// 2) 本地来源放行；
// 3) 环境变量 CORS_ORIGINS 中配置的来源放行；
// 4) 其余来源拒绝。
const corsOrigin = (
  origin: string | undefined,
  callback: CorsCallback,
): void => {
  // 读取环境变量中的额外白名单，格式："https://a.com,https://b.com"。
  const extraOrigins = (process.env.CORS_ORIGINS ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  // 某些请求场景浏览器不会带 Origin，这里统一放行以保持开发体验。
  if (!origin) {
    callback(null, true);
    return;
  }

  // 本地来源或显式白名单来源都允许跨域访问。
  if (isLocalOrigin(origin) || extraOrigins.includes(origin)) {
    callback(null, true);
    return;
  }

  // 对未知来源给出明确错误，方便排查跨域问题。
  callback(new Error(`CORS blocked: ${origin}`));
};

// 应用启动入口：创建 Nest 应用、挂载中间件与全局管道、监听端口。
async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule);

  // 前后端通常运行在不同端口（5173 / 3000），必须开启 CORS。
  app.enableCors({
    origin: corsOrigin,
    credentials: true,
  });

  // 全局 DTO 校验策略：
  // - whitelist: 自动剔除 DTO 中未声明字段
  // - transform: 将 query/body 转为 DTO 中声明的类型
  // - forbidNonWhitelisted: 出现非法字段时直接报错
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: true,
    }),
  );

  // 统一成功响应格式
  app.useGlobalInterceptors(new ResponseInterceptor());
  // 统一异常响应格式
  app.useGlobalFilters(new HttpExceptionFilter());

  // 统一监听 3000 端口。
  await app.listen(3000);
}

// 使用 void 明确忽略 Promise，满足 no-floating-promises 规则。
void bootstrap();
