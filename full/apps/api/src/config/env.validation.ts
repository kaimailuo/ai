import { z } from "zod";

const envSchema = z.object({
	NODE_ENV: z.enum(["development", "test", "production"]).optional(),
	PORT: z.coerce.number().int().positive().default(3000),
	API_PREFIX: z.string().min(1).default("api"),
	CORS_ORIGIN: z.string().url().default("http://localhost:5173"),
	DATABASE_URL: z.string().min(1),
	REDIS_URL: z.string().min(1),
	JWT_ACCESS_SECRET: z.string().min(16),
	JWT_REFRESH_SECRET: z.string().min(16),
	JWT_ACCESS_TTL_SECONDS: z.coerce.number().int().positive().default(900),
	JWT_REFRESH_TTL_SECONDS: z.coerce
		.number()
		.int()
		.positive()
		.default(60 * 60 * 24 * 7),
	BCRYPT_SALT_ROUNDS: z.coerce.number().int().min(8).max(15).default(10),
	ADMIN_EMAIL: z.string().email().optional(),
	ADMIN_PASSWORD: z.string().optional(),
});

export function validateEnv(config: Record<string, unknown>) {
	/**
	 * 启动时验证环境变量。
	 *
	 * 为什么必须在启动时做？
	 * - 配置错误如果拖到运行期才暴露，排查成本高且影响线上稳定性。
	 */
	const parsed = envSchema.safeParse(config);

	if (!parsed.success) {
		// 把所有字段错误拼接成一条可读信息，方便一次性修完。
		const message = parsed.error.issues
			.map((issue) => `${issue.path.join(".")}: ${issue.message}`)
			.join("; ");

		// 抛错后 Nest 启动会失败，提示开发者先修配置再启动。
		throw new Error(`Env validation failed: ${message}`);
	}

	// 返回经过 Zod 校验和默认值填充后的配置对象。
	return parsed.data;
}
