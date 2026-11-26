import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CreateUserDto } from './dto/create-user.dto';
import { ListUsersQueryDto } from './dto/list-users.query';
import { UpdateUserRoleDto } from './dto/update-user-role.dto';

// Users 服务：承载用户相关业务逻辑与数据访问。
@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  // 创建用户：把 DTO 映射为 Prisma create 数据。
  async create(dto: CreateUserDto) {
    try {
      return await this.prisma.user.create({
        data: {
          name: dto.name,
          email: dto.email,
        },
        // 显式限制返回字段，避免未来模型增加敏感字段时被意外透出。
        select: {
          id: true,
          name: true,
          email: true,
          createdAt: true,
          updatedAt: true,
        },
      });
    } catch (error: unknown) {
      // P2002 = 唯一索引冲突，这里转成更友好的业务错误。
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException('Email already exists');
      }

      // 其他异常保持原样抛出，交给全局异常处理。
      throw error;
    }
  }

  // 分页查询用户：基于 page/pageSize 计算 skip/take。
  async list(query: ListUsersQueryDto) {
    const { page, pageSize } = query;

    // Prisma 使用 skip/take 实现偏移分页。
    const skip = (page - 1) * pageSize;

    // 并行查询列表和总数，减少接口总耗时。
    const [items, total] = await Promise.all([
      this.prisma.user.findMany({
        skip,
        take: pageSize,
        // 保证最新数据优先返回。
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          name: true,
          email: true,
          role: true,
          createdAt: true,
          updatedAt: true,
        },
      }),
      this.prisma.user.count(),
    ]);

    return {
      items,
      meta: {
        page,
        pageSize,
        total,
      },
    };
  }

  // 管理员修改目标用户角色。
  // 这是 RBAC 最小闭环里最典型的一类后台管理动作。
  async updateRole(userId: number, dto: UpdateUserRoleDto) {
    try {
      return await this.prisma.user.update({
        where: { id: userId },
        data: {
          role: dto.role,
        },
        // 只返回管理后台真正需要的字段。
        select: {
          id: true,
          name: true,
          email: true,
          role: true,
          createdAt: true,
          updatedAt: true,
        },
      });
    } catch (error: unknown) {
      // P2025 = update 目标不存在。
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2025'
      ) {
        throw new NotFoundException('User not found');
      }

      throw error;
    }
  }
}
