import { Injectable } from '@nestjs/common';
import mysql from 'mysql2/promise';
import Redis from 'ioredis';

// 子服务状态统一成 up/down，便于聚合最终健康状态。
type ServiceStatus = 'up' | 'down';

@Injectable()
export class HealthService {
  // 检查 MySQL 连通性：建连接 -> 执行轻量 SQL -> 关闭连接。
  private async checkDb(): Promise<ServiceStatus> {
    // 优先使用环境变量，兜底使用本地默认连接串。
    const url =
      process.env.DATABASE_URL ?? 'mysql://app:app@localhost:3306/app_db';

    // 先声明在外部，便于 finally 中安全关闭。
    let conn: mysql.Connection | undefined;

    try {
      conn = await mysql.createConnection(url);

      // SELECT 1 是最轻量的探活查询。
      await conn.query('SELECT 1');
      return 'up';
    } catch {
      // 任何连接或查询异常都视为 DB 不可用。
      return 'down';
    } finally {
      // 探活接口也要释放连接，避免长期积累连接泄漏。
      await conn?.end().catch(() => undefined);
    }
  }

  // 检查 Redis 连通性：连接后 ping，最后主动断开。
  private async checkRedis(): Promise<ServiceStatus> {
    // lazyConnect=true: 只有显式 connect 时才发起连接。
    const redis = new Redis(process.env.REDIS_URL ?? 'redis://localhost:6379', {
      lazyConnect: true,
      // 探活请求不需要长重试，失败尽快返回状态。
      maxRetriesPerRequest: 1,
    });

    try {
      await redis.connect();
      await redis.ping();
      return 'up';
    } catch {
      // 连接失败或 ping 失败都视为 Redis 不可用。
      return 'down';
    } finally {
      // ioredis 的 disconnect 为同步方法，直接调用即可。
      redis.disconnect();
    }
  }

  // 聚合 API、DB、Redis 的状态，返回统一健康报告。
  async check() {
    // 并行探测，降低接口响应时间。
    const [db, redis] = await Promise.all([this.checkDb(), this.checkRedis()]);

    // 只有依赖都可用时，整体状态才是 ok。
    const status = db === 'up' && redis === 'up' ? 'ok' : 'degraded';

    return {
      status,
      services: { api: 'up', db, redis },
      // 时间戳用于排查“某一时刻抖动”问题。
      timestamp: new Date().toISOString(),
    };
  }
}
