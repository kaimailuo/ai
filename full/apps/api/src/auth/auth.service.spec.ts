import { ForbiddenException, UnauthorizedException } from "@nestjs/common";
import { Role, type User } from "@prisma/client";
import * as bcrypt from "bcryptjs";

import { AuthService } from "./auth.service";

jest.mock("bcryptjs", () => ({
	compare: jest.fn(),
	hash: jest.fn(),
}));

describe("AuthService", () => {
	// 准备一份稳定的用户夹具数据，避免每个测试重复构造。
	const user: User = {
		id: 1,
		email: "dev@example.com",
		name: "Dev",
		passwordHash: "hashed-password",
		role: Role.USER,
		createdAt: new Date("2026-01-01T00:00:00.000Z"),
		updatedAt: new Date("2026-01-01T00:00:00.000Z"),
	};

	const usersService = {
		createUser: jest.fn(),
		findByEmail: jest.fn(),
		findById: jest.fn(),
	};

	const jwtService = {
		signAsync: jest.fn(),
		verifyAsync: jest.fn(),
	};

	const redisService = {
		get: jest.fn(),
		setEx: jest.fn(),
		del: jest.fn(),
	};

	const configService = {
		getOrThrow: jest.fn((key: string) => {
			const values: Record<string, unknown> = {
				JWT_ACCESS_SECRET: "access-secret-123456",
				JWT_REFRESH_SECRET: "refresh-secret-123456",
				JWT_ACCESS_TTL_SECONDS: 900,
				JWT_REFRESH_TTL_SECONDS: 604800,
				BCRYPT_SALT_ROUNDS: 10,
			};
			return values[key];
		}),
	};

	let service: AuthService;

	beforeEach(() => {
		// 每个用例前清理 mock，防止上一个用例的调用记录污染当前断言。
		jest.restoreAllMocks();
		jest.clearAllMocks();
		service = new AuthService(
			usersService as never,
			jwtService as never,
			redisService as never,
			configService as never,
		);
	});

	it("登录成功时应返回用户和 tokens", async () => {
		// 模拟用户存在。
		usersService.findByEmail.mockResolvedValue(user);
		// 模拟签发 access / refresh token。
		jwtService.signAsync
			.mockResolvedValueOnce("access-token")
			.mockResolvedValueOnce("refresh-token");
		// 模拟密码校验通过。
		(bcrypt.compare as unknown as jest.Mock).mockResolvedValueOnce(true);
		// 模拟 refresh token 哈希写入 Redis。
		(bcrypt.hash as unknown as jest.Mock).mockResolvedValueOnce("refresh-hash");

		const result = await service.login({ email: "dev@example.com", password: "Password@123" });

		expect(result.user.email).toBe("dev@example.com");
		expect(result.tokens.accessToken).toBe("access-token");
		expect(result.tokens.refreshToken).toBe("refresh-token");
		expect(redisService.setEx).toHaveBeenCalledTimes(1);
	});

	it("密码错误时应抛出 UnauthorizedException", async () => {
		usersService.findByEmail.mockResolvedValue(user);
		// 模拟密码校验失败。
		(bcrypt.compare as unknown as jest.Mock).mockResolvedValueOnce(false);

		await expect(
			service.login({ email: "dev@example.com", password: "wrong-password" }),
		).rejects.toBeInstanceOf(UnauthorizedException);
		expect(redisService.setEx).not.toHaveBeenCalled();
	});

	it("refresh token 不存在时应抛出 ForbiddenException", async () => {
		// 模拟 refresh token 验签通过，但 Redis 无会话记录。
		jwtService.verifyAsync.mockResolvedValue({
			sub: 1,
			email: "dev@example.com",
			role: "USER",
			jti: "jti-1",
			tokenType: "refresh",
		});
		redisService.get.mockResolvedValue(null);

		await expect(service.refresh({ refreshToken: "stale-token" })).rejects.toBeInstanceOf(
			ForbiddenException,
		);
	});
});
