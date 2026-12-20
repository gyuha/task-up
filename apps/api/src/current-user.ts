import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';
import type { User } from './entities.js';

/** auth.ts와 spaces.ts가 서로를 불러오는 순환을 피하려고 따로 둔다. */
export const CurrentUser = createParamDecorator(
  (_: unknown, ctx: ExecutionContext) => ctx.switchToHttp().getRequest<Request & { user: User }>().user,
);
