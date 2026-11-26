import { Module } from '@nestjs/common';
import { UsersController } from './users.controller';
import { UsersService } from './users.service';

// Users 模块：聚合用户领域的 controller 与 service。
@Module({
  controllers: [UsersController],
  providers: [UsersService],
})
export class UsersModule {}
