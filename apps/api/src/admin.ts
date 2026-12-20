import {
  BadRequestException, Body, Controller, Delete, ForbiddenException, Get, HttpCode, Injectable, NotFoundException,
  type OnApplicationBootstrap, Param, ParseIntPipe, Patch, Post,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsBoolean, IsIn, IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';
import { Not, Repository } from 'typeorm';
import { AuthService, CurrentUser } from './auth.js';
import { Setting, SpaceMember, User, type UserRole } from './entities.js';
import { Live } from './live.js';
import { trim } from './util.js';

class SettingsDto {
  @IsOptional() @trim @IsString() @IsNotEmpty() @MaxLength(60) name?: string;
  @IsOptional() @IsBoolean() requireApproval?: boolean;
  @IsOptional() @IsBoolean() allowSignup?: boolean;
}

class UserUpdateDto {
  @IsOptional() @IsIn(['admin', 'member']) role?: UserRole;
  @IsOptional() @IsIn(['active', 'disabled']) status?: 'active' | 'disabled';
}

const DEFAULTS = { name: 'Task Up', requireApproval: 'true', allowSignup: 'true' };

@Injectable()
export class AdminService implements OnApplicationBootstrap {
  constructor(
    @InjectRepository(User) private users: Repository<User>,
    @InjectRepository(Setting) private settings: Repository<Setting>,
    @InjectRepository(SpaceMember) private members: Repository<SpaceMember>,
    private auth: AuthService,
    private live: Live,
  ) {}

  /** 관리자가 없던 기존 데이터는 가장 먼저 가입한 사람을 관리자로 삼는다. */
  async onApplicationBootstrap() {
    if (await this.users.existsBy({ role: 'admin' })) return;
    const first = await this.users.find({ order: { id: 'ASC' }, take: 1 });
    if (first[0]) await this.users.update(first[0].id, { role: 'admin', status: 'active' });
  }

  async read() {
    const rows = new Map((await this.settings.find()).map((s) => [s.key, s.value]));
    const flag = (key: 'requireApproval' | 'allowSignup') => (rows.get(key) ?? DEFAULTS[key]) !== 'false';
    return { name: rows.get('name') ?? DEFAULTS.name, requireApproval: flag('requireApproval'), allowSignup: flag('allowSignup') };
  }

  async update(dto: SettingsDto) {
    if (dto.name !== undefined) await this.settings.save({ key: 'name', value: dto.name });
    if (dto.requireApproval !== undefined) await this.settings.save({ key: 'requireApproval', value: String(dto.requireApproval) });
    if (dto.allowSignup !== undefined) await this.settings.save({ key: 'allowSignup', value: String(dto.allowSignup) });
    this.live.changed();
    return this.read();
  }

  list() {
    return this.users.find({ where: { status: Not('deleted') }, order: { id: 'ASC' } });
  }

  private async target(id: number) {
    const user = await this.users.findOneBy({ id });
    if (!user) throw new NotFoundException();
    return user;
  }

  async approve(id: number) {
    const user = await this.target(id);
    if (user.status !== 'pending') throw new BadRequestException('Not waiting for approval');
    await this.users.update(id, { status: 'active' });
    this.live.changed();
  }

  async change(id: number, dto: UserUpdateDto, me: User) {
    const user = await this.target(id);
    if (id === me.id) throw new BadRequestException('You cannot change your own role or access');
    if (user.status === 'pending') throw new BadRequestException('Approve the sign-up first');
    if (dto.role) await this.users.update(id, { role: dto.role });
    if (dto.status) {
      await this.users.update(id, { status: dto.status });
      if (dto.status === 'disabled') await this.auth.endSessions(id);
    }
    this.live.changed();
  }

  /** 승인 대기 중인 신청만 거절(삭제)할 수 있다. 활동 기록이 있는 사람은 막기만 한다. */
  async reject(id: number) {
    const user = await this.target(id);
    if (user.status !== 'pending') throw new BadRequestException('Only pending sign-ups can be rejected');
    await this.users.delete(id);
    this.live.changed();
  }

  /** 비활성화된 사용자만 소프트 삭제한다. 행은 남겨 작업·댓글 기록을 보존하고, 목록과 Space 멤버에서만 뺀다. */
  async remove(id: number) {
    const user = await this.target(id);
    if (user.status !== 'disabled') throw new BadRequestException('Only disabled users can be deleted');
    await this.users.update(id, { status: 'deleted' });
    await this.members.delete({ userId: id });
    await this.auth.endSessions(id);
    this.live.changed();
  }
}

const adminOnly = (user: User) => {
  if (user.role !== 'admin') throw new ForbiddenException('Admins only');
};

@Controller()
export class AdminController {
  constructor(private service: AdminService) {}

  @Get('settings')
  read() { return this.service.read(); }

  @Patch('settings')
  update(@CurrentUser() user: User, @Body() dto: SettingsDto) { adminOnly(user); return this.service.update(dto); }

  @Get('admin/users')
  list(@CurrentUser() user: User) { adminOnly(user); return this.service.list(); }

  @Post('admin/users/:id/approve') @HttpCode(204)
  approve(@CurrentUser() user: User, @Param('id', ParseIntPipe) id: number) { adminOnly(user); return this.service.approve(id); }

  @Patch('admin/users/:id') @HttpCode(204)
  change(@CurrentUser() user: User, @Param('id', ParseIntPipe) id: number, @Body() dto: UserUpdateDto) { adminOnly(user); return this.service.change(id, dto, user); }

  @Delete('admin/users/:id') @HttpCode(204)
  reject(@CurrentUser() user: User, @Param('id', ParseIntPipe) id: number) { adminOnly(user); return this.service.reject(id); }

  @Delete('admin/users/:id/account') @HttpCode(204)
  remove(@CurrentUser() user: User, @Param('id', ParseIntPipe) id: number) { adminOnly(user); return this.service.remove(id); }
}
