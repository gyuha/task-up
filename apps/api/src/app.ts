import { Module, ValidationPipe } from '@nestjs/common';
import { APP_GUARD, NestFactory } from '@nestjs/core';
import { TypeOrmModule } from '@nestjs/typeorm';
import cookieParser from 'cookie-parser';
import { AuthController, AuthGuard, AuthService } from './auth.js';
import { dbFile } from './config.js';
import { entities } from './entities.js';
import { Live } from './live.js';
import { SpacesController, SpacesService } from './spaces.js';
import { TasksController, TasksService } from './tasks.js';

@Module({
  imports: [
    TypeOrmModule.forRoot({ type: 'better-sqlite3', database: dbFile, entities, synchronize: true }),
    TypeOrmModule.forFeature(entities),
  ],
  controllers: [AuthController, SpacesController, TasksController],
  providers: [Live, AuthService, SpacesService, TasksService, { provide: APP_GUARD, useClass: AuthGuard }],
})
export class AppModule {}

export async function createApp() {
  const app = await NestFactory.create(AppModule, { logger: ['error', 'warn'] });
  app.setGlobalPrefix('api');
  app.use(cookieParser());
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
  return app;
}
