import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';

async function bootstrap(): Promise<void> {
  // Default logger kept minimal; never log request/response bodies to preserve zero-persistence privacy.
  const app = await NestFactory.create(AppModule, {
    logger: ['error', 'warn'],
  });
  await app.listen(process.env['PORT'] ?? 3000);
}

void bootstrap();
