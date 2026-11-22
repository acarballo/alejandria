import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import cookieParser from 'cookie-parser';
import { AppModule } from './app.module';
import { StorageService } from './modules/storage/storage.service';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  app.setGlobalPrefix('api');
  app.use(cookieParser());
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  const storage = app.get(StorageService);
  app.useStaticAssets(storage.mediaDir, { prefix: '/media/' });

  const config = app.get(ConfigService);
  const port = config.get<number>('API_PORT', 3000);

  await app.listen(port);
  console.log(`Alejandría API escuchando en http://localhost:${port}/api`);
}

void bootstrap();
