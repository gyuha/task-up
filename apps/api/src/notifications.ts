import { BadRequestException, Body, Controller, Get, HttpCode, Injectable, NotFoundException, Param, ParseIntPipe, Patch, Query } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Type } from 'class-transformer';
import { IsBoolean, IsIn, IsInt, IsOptional } from 'class-validator';
import { In, LessThanOrEqual, Repository } from 'typeorm';
import { AccessService } from './access.js';
import { CurrentUser } from './current-user.js';
import { Comment, Notification, type Task, type User } from './entities.js';
import { Live } from './live.js';

const STATES = {
  unread: { read: false, archived: false },
  read: { read: true, archived: false },
  archived: { archived: true },
};

class ListNotificationsDto {
  @IsIn(Object.keys(STATES)) state: keyof typeof STATES;
  @IsOptional() @Type(() => Number) @IsInt() spaceId?: number;
}
class UpdateNotificationDto {
  @IsOptional() @IsBoolean() read?: boolean;
  @IsOptional() @IsBoolean() archived?: boolean;
}
/** 지금 보고 있는 목록(상태와 Space)을 한꺼번에 바꾼다. upTo보다 나중에 온 알림은 아직 보지 못한 것이라 그대로 둔다. */
class UpdateAllDto extends UpdateNotificationDto {
  @IsIn(Object.keys(STATES)) state: keyof typeof STATES;
  @IsOptional() @IsInt() spaceId?: number;
  @IsInt() upTo: number;
}

@Injectable()
export class NotificationsService {
  constructor(
    @InjectRepository(Notification) private notifications: Repository<Notification>,
    @InjectRepository(Comment) private comments: Repository<Comment>,
    private access: AccessService,
    private live: Live,
  ) {}

  /** 태스크에 포함된 사람(담당자, 만든 사람, 댓글 쓴 사람)에게 알린다. 바꾼 본인은 뺀다. */
  async notify(task: Task, actorId: number, what: { from: string; to: string } | { commentId: number }) {
    const comments = await this.comments.find({ where: { taskId: task.id }, select: { id: true, userId: true } });
    const people = new Set([task.createdById, ...task.assignees.map((u) => u.id), ...comments.map((c) => c.userId)]);
    people.delete(actorId);
    if (!people.size) return;
    await this.notifications.insert([...people].map((userId) => ({ userId, taskId: task.id, actorId, ...what })));
    this.live.notify([...people]);
  }

  /** 지금 볼 수 있는 Space에 있는, 이 상태의 내 알림 */
  private async mine(user: User, state: keyof typeof STATES, spaceId?: number) {
    const spaceIds = [...(await this.access.visible(user)).keys()].filter((id) => spaceId === undefined || id === spaceId);
    return { userId: user.id, ...STATES[state], task: { list: { spaceId: In(spaceIds) } } };
  }

  /** 지금 볼 수 있는 Space의 알림만, 최신순으로. 안 읽은 것은 모두, 나머지는 최근 200개까지 돌려준다. */
  async list(user: User, { state, spaceId }: ListNotificationsDto) {
    const found = await this.notifications.find({
      where: await this.mine(user, state, spaceId),
      relations: { task: { list: true }, comment: true },
      order: { id: 'DESC' },
      take: state === 'unread' ? undefined : 200,
    });
    return found.map(({ id, actorId, from, to, read, archived, createdAt, comment, task }) => ({
      id, actorId, from, to, read, archived, createdAt, comment: comment?.body ?? null,
      task: { id: task.id, key: task.key, code: task.code, title: task.title },
      listCode: task.list.code, spaceId: task.list.spaceId,
    }));
  }

  async update(id: number, dto: UpdateNotificationDto, user: User) {
    const found = await this.notifications.findOneBy({ id, userId: user.id });
    if (!found) throw new NotFoundException();
    await this.notifications.save({ ...found, ...dto });
    this.live.notify([user.id]);
  }

  async updateAll({ state, spaceId, upTo, read, archived }: UpdateAllDto, user: User) {
    if (read === undefined && archived === undefined) throw new BadRequestException('Nothing to change');
    const found = await this.notifications.find({ select: { id: true }, where: { ...(await this.mine(user, state, spaceId)), id: LessThanOrEqual(upTo) } });
    await this.notifications.update({ id: In(found.map((n) => n.id)) }, { read, archived });
    this.live.notify([user.id]);
  }
}

/** 알림은 받은 사람만 보고 바꾼다. */
@Controller('notifications')
export class NotificationsController {
  constructor(private service: NotificationsService) {}

  @Get()
  list(@Query() query: ListNotificationsDto, @CurrentUser() user: User) {
    return this.service.list(user, query);
  }

  @Patch() @HttpCode(204)
  updateAll(@Body() dto: UpdateAllDto, @CurrentUser() user: User) {
    return this.service.updateAll(dto, user);
  }

  @Patch(':id') @HttpCode(204)
  update(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateNotificationDto, @CurrentUser() user: User) {
    return this.service.update(id, dto, user);
  }
}
