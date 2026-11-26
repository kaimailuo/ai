import { ConflictException, Injectable } from "@nestjs/common";
import { Prisma, Role, User } from "@prisma/client";

import { PrismaService } from "../prisma/prisma.service";

type CreateUserInput = {
	email: string;
	name: string;
	passwordHash: string;
	role?: Role;
};

@Injectable()
export class UsersService {
	constructor(private readonly prisma: PrismaService) {}

	/**
	 * 创建用户。
	 *
	 * 为什么在这里捕获 Prisma 错误？
	 * - 控制器层不应该理解数据库错误码。
	 * - 在服务层转成业务异常，API 返回会更稳定、可预期。
	 */
	async createUser(input: CreateUserInput): Promise<User> {
		try {
			// 数据写入只保留业务需要字段，角色默认 USER。
			return await this.prisma.user.create({
				data: {
					email: input.email,
					name: input.name,
					passwordHash: input.passwordHash,
					role: input.role ?? Role.USER,
				},
			});
		} catch (error: unknown) {
			// P2002 代表唯一键冲突，这里对应 email unique 约束。
			if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
				throw new ConflictException("邮箱已被注册");
			}
			// 其余错误继续抛出，由全局异常层处理。
			throw error;
		}
	}

	/**
	 * 按邮箱查询用户。
	 * 登录流程会频繁调用，单独封装后便于后续加缓存或观测埋点。
	 */
	async findByEmail(email: string): Promise<User | null> {
		return this.prisma.user.findUnique({ where: { email } });
	}

	/**
	 * 按主键查询用户。
	 * 典型场景：/me、refresh 后回源确认用户状态。
	 */
	async findById(id: number): Promise<User | null> {
		return this.prisma.user.findUnique({ where: { id } });
	}
}
