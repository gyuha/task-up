import { Injectable, Module, ValidationPipe, type OnApplicationBootstrap } from '@nestjs/common';
import { APP_GUARD, NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { InjectDataSource, TypeOrmModule } from '@nestjs/typeorm';
import { DataSource, IsNull } from 'typeorm';
import cookieParser from 'cookie-parser';
import { AccessService } from './access.js';
import { AdminController, AdminService } from './admin.js';
import { AuthController, AuthGuard, AuthService } from './auth.js';
import { dbFile } from './config.js';
import { DocsController, DocsService } from './docs.js';
import { CodeSubscriber, entities, newCode, Task, TaskList } from './entities.js';
import { Live } from './live.js';
import { NotificationsController, NotificationsService } from './notifications.js';
import { SpacesController, SpacesService } from './spaces.js';
import { TasksController, TasksService } from './tasks.js';

/** 코드가 생기기 전에 만든 리스트와 태스크에 코드를 채운다. */
@Injectable()
export class CodeBackfill implements OnApplicationBootstrap {
  constructor(@InjectDataSource() private db: DataSource) {}

  async onApplicationBootstrap() {
    for (const target of [TaskList, Task]) {
      const repo = this.db.getRepository<{ id: number; code: string | null }>(target);
      const used = new Set((await repo.find({ select: { code: true } })).map((r) => r.code));
      for (const { id } of await repo.find({ where: { code: IsNull() }, select: { id: true } })) {
        let code = newCode();
        while (used.has(code)) code = newCode();
        used.add(code);
        await repo.update(id, { code });
      }
    }
  }
}

@Module({
  imports: [
    TypeOrmModule.forRoot({ type: 'better-sqlite3', database: dbFile, entities, subscribers: [CodeSubscriber], synchronize: true }),
    TypeOrmModule.forFeature(entities),
  ],
  controllers: [AdminController, AuthController, DocsController, NotificationsController, SpacesController, TasksController],
  providers: [Live, CodeBackfill, AccessService, AdminService, AuthService, DocsService, NotificationsService, SpacesService, TasksService, { provide: APP_GUARD, useClass: AuthGuard }],
})
export class AppModule {}

export async function createApp() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { logger: ['error', 'warn'] });
  app.useBodyParser('json', { limit: '50mb' });
  app.setGlobalPrefix('api');
  app.use(cookieParser());
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
  return app;
}
