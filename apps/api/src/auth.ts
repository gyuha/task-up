import {
  BadRequestException, Body, CanActivate, ConflictException, Controller, createParamDecorator, Delete, ExecutionContext, ForbiddenException, Get,
  HttpCode, Injectable, NotFoundException, Param, ParseIntPipe, Patch, Post, Req, Res, SetMetadata, UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { InjectRepository } from '@nestjs/typeorm';
import { Transform } from 'class-transformer';
import { IsEmail, IsHexColor, IsNotEmpty, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import type { CookieOptions, Request, Response } from 'express';
import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { In, LessThan, Repository } from 'typeorm';
import { ApiKey, Session, Setting, User } from './entities.js';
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

class ProfileDto {
  @IsOptional() @trim @IsString() @IsNotEmpty() @MaxLength(60) name?: string;
  @IsOptional() @IsHexColor() color?: string;
}

class PasswordDto {
  @IsString() @MaxLength(200) current: string;
  @IsString() @MinLength(8) @MaxLength(200) next: string;
}

class CreateApiKeyDto {
  @trim @IsString() @IsNotEmpty() @MaxLength(80) name: string;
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
    @InjectRepository(ApiKey) private apiKeys: Repository<ApiKey>,
    @InjectRepository(Setting) private settings: Repository<Setting>,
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
    const count = await this.users.count();
    // 관리자가 설정에서 가입을 닫았으면 막는다. 사용자가 없을 때(첫 관리자)만 예외다.
    if (count > 0 && (await this.settings.findOneBy({ key: 'allowSignup' }))?.value === 'false') throw new ForbiddenException('Sign-ups are closed');
    if (await this.users.existsBy({ email: dto.email })) throw new ConflictException('Email already in use');
    // 첫 가입자는 관리자. 이후에는 설정에 따라 승인을 기다리거나(기본) 바로 쓴다.
    const approval = (await this.settings.findOneBy({ key: 'requireApproval' }))?.value !== 'false';
    const user = await this.users.save({
      email: dto.email,
      name: dto.name,
      color: COLORS[count % COLORS.length],
      passwordHash: await hashPassword(dto.password),
      role: count === 0 ? 'admin' : 'member',
      status: count === 0 || !approval ? 'active' : 'pending',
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
    if (found.status === 'pending') throw new ForbiddenException('Your sign-up is waiting for admin approval');
    if (found.status === 'disabled') throw new ForbiddenException('Your account has been disabled');
    await this.users.update(found.id, { lastActiveAt: new Date() });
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
    if (!session || session.expiresAt <= Date.now() || session.user.status !== 'active') return null;
    const seen = session.user.lastActiveAt?.getTime() ?? 0;
    if (Date.now() - seen > 60_000) await this.users.update(session.userId, { lastActiveAt: new Date() }); // 마지막 활동은 1분 단위로만 갱신한다.
    return session.user;
  }

  async closeSession(token: string) {
    await this.sessions.delete({ tokenHash: sha256(token) });
    this.live.disconnect(sha256(token));
  }

  /** 담당자 목록과 이름 표시에 쓴다. 승인 대기 중인 사람은 아직 구성원이 아니다. */
  members() {
    return this.users.find({ where: { status: In(['active', 'disabled']) }, order: { id: 'ASC' } });
  }

  async updateProfile(id: number, dto: ProfileDto) {
    if (Object.keys(dto).length) await this.users.update(id, dto);
    this.live.changed();
    return this.users.findOneByOrFail({ id });
  }

  async changePassword(id: number, dto: PasswordDto, keepToken: string) {
    const found = await this.users.createQueryBuilder('u').addSelect('u.passwordHash').where('u.id = :id', { id }).getOneOrFail();
    if (!(await verifyPassword(dto.current, found.passwordHash))) throw new BadRequestException('Current password is incorrect');
    await this.users.update(id, { passwordHash: await hashPassword(dto.next) });
    // 다른 기기의 로그인은 끊는다.
    const rows = await this.sessions.find({ where: { userId: id } });
    for (const { tokenHash } of rows) {
      if (tokenHash === sha256(keepToken)) continue;
      await this.sessions.delete({ tokenHash });
      this.live.disconnect(tokenHash);
    }
  }

  /** 계정을 막거나 지울 때 로그인 상태를 모두 끊는다. */
  async endSessions(userId: number) {
    for (const { tokenHash } of await this.sessions.find({ where: { userId } })) this.live.disconnect(tokenHash);
    await this.sessions.delete({ userId });
  }

  listApiKeys(userId: number) {
    return this.apiKeys.find({ where: { userId }, order: { id: 'DESC' } });
  }

  async createApiKey(userId: number, dto: CreateApiKeyDto) {
    const raw = `tup_${randomBytes(24).toString('hex')}`;
    const prefix = raw.slice(0, 12);
    const saved = await this.apiKeys.save(
      this.apiKeys.create({ userId, name: dto.name, prefix, keyHash: sha256(raw) }),
    );
    return { id: saved.id, name: saved.name, prefix: saved.prefix, key: raw, createdAt: saved.createdAt };
  }

  async revokeApiKey(userId: number, id: number) {
    const res = await this.apiKeys.delete({ id, userId });
    if (!res.affected) throw new NotFoundException('API key not found');
  }

  async userForApiKey(rawKey: string | undefined) {
    if (!rawKey) return null;
    const found = await this.apiKeys.findOne({ where: { keyHash: sha256(rawKey) }, relations: { user: true } });
    if (!found || found.user.status !== 'active') return null;
    const seen = found.lastUsedAt?.getTime() ?? 0;
    if (Date.now() - seen > 60_000) await this.apiKeys.update(found.id, { lastUsedAt: new Date() });
    return found.user;
  }
}

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(private auth: AuthService, private reflector: Reflector) {}

  async canActivate(ctx: ExecutionContext) {
    if (this.reflector.getAllAndOverride<boolean>('public', [ctx.getHandler(), ctx.getClass()])) return true;
    const req = ctx.switchToHttp().getRequest<AuthedRequest>();
    const authHeader = req.headers.authorization;
    const bearer = typeof authHeader === 'string' && authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : undefined;
    const headerKey = bearer || (typeof req.headers['x-api-key'] === 'string' ? req.headers['x-api-key'].trim() : undefined);
    const user = headerKey ? await this.auth.userForApiKey(headerKey) : await this.auth.userFor(req.cookies[COOKIE]);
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
    const user = await this.auth.register(dto);
    return user.status === 'pending' ? { pending: true } : this.signIn(res, user);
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

  @Patch('auth/me')
  updateMe(@CurrentUser() user: User, @Body() dto: ProfileDto) { return this.auth.updateProfile(user.id, dto); }

  @Post('auth/password') @HttpCode(204)
  async password(@CurrentUser() user: User, @Body() dto: PasswordDto, @Req() req: Request) {
    await this.auth.changePassword(user.id, dto, req.cookies[COOKIE]);
  }

  @Get('users')
  members() {
    return this.auth.members();
  }

  @Get('auth/api-keys')
  listApiKeys(@CurrentUser() user: User) {
    return this.auth.listApiKeys(user.id);
  }

  @Post('auth/api-keys')
  createApiKey(@CurrentUser() user: User, @Body() dto: CreateApiKeyDto) {
    return this.auth.createApiKey(user.id, dto);
  }

  @Delete('auth/api-keys/:id') @HttpCode(204)
  revokeApiKey(@CurrentUser() user: User, @Param('id', ParseIntPipe) id: number) {
    return this.auth.revokeApiKey(user.id, id);
  }
}
