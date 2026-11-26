import { Injectable, OnModuleDestroy } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import Redis from "ioredis";

@Injectable()
export class RedisService implements OnModuleDestroy {
	private readonly client: Redis;

	// 在构造阶段建立单实例连接，避免每次请求重复创建 Redis 连接。
	constructor(configService: ConfigService) {
		const redisUrl = configService.getOrThrow<string>("REDIS_URL");
		this.client = new Redis(redisUrl, {
			// 请求最大重试设置为 1，避免网络异常时请求长时间卡住。
			maxRetriesPerRequest: 1,
			// 等待 Redis ready 再接收请求，可减少启动期偶发失败。
			enableReadyCheck: true,
		});
	}

	// 暴露底层 client 以支持后续 pub/sub、pipeline 等高级场景。
	get rawClient() {
		return this.client;
	}

	// get 用于读取 refresh token 会话、缓存等短值场景。
	async get(key: string) {
		// 返回 null 代表 key 不存在，这是判断会话失效的重要信号。
		return this.client.get(key);
	}

	// setEx 强制带过期时间，防止会话键永久残留。
	async setEx(key: string, ttlSeconds: number, value: string) {
		// EX=seconds，确保 key 自动过期，减少内存泄漏风险。
		await this.client.set(key, value, "EX", ttlSeconds);
	}

	// del 提供统一删除入口，便于后续打点审计会话失效行为。
	async del(key: string) {
		// 即使 key 不存在，Redis 也会安全返回，不会抛异常。
		await this.client.del(key);
	}

	// ping 用于健康检查接口快速验证 Redis 可用性。
	async ping() {
		return this.client.ping();
	}

	// 模块销毁时主动关闭连接，避免开发热更新后产生连接泄漏。
	async onModuleDestroy() {
		await this.client.quit();
	}
}
