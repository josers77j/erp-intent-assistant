import { describe, expect, it, beforeEach } from 'vitest';
import { Test, type TestingModule } from '@nestjs/testing';
import { PACKAGE_NAME } from '@erp-intent/core';
import { AppController } from './app.controller';
import { AppService } from './app.service';

describe('AppController', () => {
  let appController: AppController;
  let appService: AppService;

  beforeEach(async () => {
    const app: TestingModule = await Test.createTestingModule({
      controllers: [AppController],
      providers: [AppService],
    }).compile();

    appController = app.get<AppController>(AppController);
    appService = app.get<AppService>(AppService);
  });

  it('returns { status: "ok" } on GET /health', () => {
    expect(appController.getHealth()).toEqual({ status: 'ok' });
  });

  it('links @erp-intent/core via CJS/ESM exports', () => {
    expect(appService.getCorePackageName()).toBe(PACKAGE_NAME);
  });
});
