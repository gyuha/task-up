import {
  Body, CanActivate, ConflictException, Controller, createParamDecorator, ExecutionContext, Get,
  HttpCode, Injectable, Post, Req, Res, SetMetadata, UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { InjectRepository } from '@nestjs/typeorm';
import { Transform } from 'class-transformer';
import { IsEmail, IsNotEmpty, IsString, MaxLength, MinLength } from 'class-validator';
import type { CookieOptions, Request, Response } from 'express';
import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { LessThan, Repository } from 'typeorm';
import { Session, User } from './entities.js';
import { Live } from './live.js';
import { SpacesService } from './spaces.js';
import { trim } from './util.js';

const COOKIE = 'taskup_session';
const SESSION_MS = 30 * 24 * 60 * 60 * 1000;
const COLORS = ['#40b8a0', '#ab4aba', '#3e63dd', '#e5484d', '#f76b15', '#a18072', '#0797b9', '#e93d82'];

const scryptAsync = promisify(scrypt) as (pw: string, salt: string, len: number) => Promise<Buffer>;
const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');

export async function hashPassword(password: string) {
  const salt = randomBytes(16).toString('hex');
  return `${salt}:${(await scryptAsync(password, salt, 64)).toString('hex')}`;
}

async function verifyPassword(password: string, stored: string) {
  const [salt, hash] = stored.split(':');
  return timingSafeEqual(await scryptAsync(password, salt, 64), Buffer.from(hash, 'hex'));
}

const normalizeEmail = Transform(({ value }) => (typeof value === 'string' ? value.trim().toLowerCase() : value));

class LoginDto {
  @normalizeEmail @IsEmail() email: string;
  @IsString() @MaxLength(200) password: string;
}

class RegisterDto {
  @normalizeEmail @IsEmail() email: string;
  @IsString() @MinLength(8) @MaxLength(200) password: string;
  @trim @IsString() @IsNotEmpty() @MaxLength(60) name: string;
}

type AuthedRequest = Request & { user: User };

export const Public = () => SetMetadata('public', true);
export const CurrentUser = createParamDecorator(
  (_: unknown, ctx: ExecutionContext) => ctx.switchToHttp().getRequest<AuthedRequest>().user,
);

@Injectable()
export class AuthService {
  constructor(
    @InjectRepository(User) private users: Repository<User>,
    @InjectRepository(Session) private sessions: Repository<Session>,
    private spaces: SpacesService,
    private live: Live,
  ) {
    live.identify = async (cookies) => {
      const token = cookies?.split('; ').find((c) => c.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1);
      const user = await this.userFor(token);
      return user && { userId: user.id, session: sha256(token!) };
    };
  }

  async register(dto: RegisterDto) {
    if (await this.users.existsBy({ email: dto.email })) throw new ConflictException('Email already in use');
    const count = await this.users.count();
    const user = await this.users.save({
      email: dto.email,
      name: dto.name,
      color: COLORS[count % COLORS.length],
      passwordHash: await hashPassword(dto.password),
    });
    await this.spaces.ensureDefault();
    this.live.changed();
    return this.users.findOneByOrFail({ id: user.id });
  }

  async login(dto: LoginDto) {
    const found = await this.users
      .createQueryBuilder('u').addSelect('u.passwordHash').where('u.email = :email', { email: dto.email }).getOne();
    if (!found || !(await verifyPassword(dto.password, found.passwordHash))) {
      throw new UnauthorizedException('Incorrect email or password');
    }
    return this.users.findOneByOrFail({ id: found.id });
  }

  async openSession(userId: number) {
    const now = Date.now();
    await this.sessions.delete({ expiresAt: LessThan(now) });
    const token = randomBytes(32).toString('hex');
    await this.sessions.insert({ tokenHash: sha256(token), userId, expiresAt: now + SESSION_MS });
    return token;
  }

  async userFor(token: string | undefined) {
    if (!token) return null;
    const session = await this.sessions.findOne({ where: { tokenHash: sha256(token) }, relations: { user: true } });
    return session && session.expiresAt > Date.now() ? session.user : null;
  }

  async closeSession(token: string) {
    await this.sessions.delete({ tokenHash: sha256(token) });
    this.live.disconnect(sha256(token));
  }

  members() {
    return this.users.find({ order: { id: 'ASC' } });
  }
}

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(private auth: AuthService, private reflector: Reflector) {}

  async canActivate(ctx: ExecutionContext) {
    if (this.reflector.getAllAndOverride<boolean>('public', [ctx.getHandler(), ctx.getClass()])) return true;
    const req = ctx.switchToHttp().getRequest<AuthedRequest>();
    const user = await this.auth.userFor(req.cookies[COOKIE]);
    if (!user) throw new UnauthorizedException();
    req.user = user;
    return true;
  }
}

@Controller()
export class AuthController {
  constructor(private auth: AuthService) {}

  private async signIn(res: Response, user: User) {
    const options: CookieOptions = {
      httpOnly: true, sameSite: 'lax', secure: process.env.COOKIE_SECURE === 'true', maxAge: SESSION_MS,
    };
    res.cookie(COOKIE, await this.auth.openSession(user.id), options);
    return user;
  }

  @Public() @Post('auth/register')
  async register(@Body() dto: RegisterDto, @Res({ passthrough: true }) res: Response) {
    return this.signIn(res, await this.auth.register(dto));
  }

  @Public() @Post('auth/login') @HttpCode(200)
  async login(@Body() dto: LoginDto, @Res({ passthrough: true }) res: Response) {
    return this.signIn(res, await this.auth.login(dto));
  }

  @Post('auth/logout') @HttpCode(204)
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    await this.auth.closeSession(req.cookies[COOKIE]);
    res.clearCookie(COOKIE);
  }

  @Get('auth/me')
  me(@CurrentUser() user: User) {
    return user;
  }

  @Get('users')
  members() {
    return this.auth.members();
  }
}
