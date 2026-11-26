import { Test, TestingModule } from '@nestjs/testing';
import { AppController } from './app.controller';
import { AppService } from './app.service';

// 基础单测：验证根控制器是否返回预期文本。
describe('AppController', () => {
  let appController: AppController;

  beforeEach(async () => {
    // 每个用例前创建一个干净的测试模块。
    const app: TestingModule = await Test.createTestingModule({
      controllers: [AppController],
      providers: [AppService],
    }).compile();

    // 从测试模块中取出被测控制器实例。
    appController = app.get<AppController>(AppController);
  });

  describe('root', () => {
    // 断言根接口调用链路：Controller -> Service。
    it('should return "Hello World!"', () => {
      expect(appController.getHello()).toBe('Hello World!');
    });
  });
});
