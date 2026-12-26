import {
  BadRequestException, Body, ConflictException, Controller, Delete, ForbiddenException, Get, HttpCode, Injectable,
  NotFoundException, Param, ParseIntPipe, Patch, Post, Put, Query, Res, UploadedFile, UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { InjectRepository } from '@nestjs/typeorm';
import { Type } from 'class-transformer';
import {
  IsArray, IsBoolean, IsInt, IsISO8601, IsNotEmpty, IsObject, IsOptional, IsString, Matches, Max, MaxLength, Min,
  ValidateIf, ValidateNested,
} from 'class-validator';
import type { Response } from 'express';
import { diskStorage } from 'multer';
import { randomUUID } from 'node:crypto';
import { unlink } from 'node:fs/promises';
import { In, IsNull, MoreThan, Repository } from 'typeorm';
import { AccessService } from './access.js';
import { CurrentUser } from './current-user.js';
import { uploadDir } from './config.js';
import { matchesText } from './hangul.js';
import { NotificationsService } from './notifications.js';
import { Activity, Attachment, ChecklistItem, Comment, CustomField, Dependency, FieldValue, Reaction, Space, Status, Tag, Task, TaskKeyAlias, TaskList, User } from './entities.js';
import { Live } from './live.js';
import { SpacesService } from './spaces.js';
import { trim } from './util.js';

const PRIORITIES = ['Urgent', 'High', 'Normal', 'Low'];
/** 브라우저에서 바로 열어도 스크립트가 실행되지 않는 형식만 inline으로 보낸다. */
const IMAGE_MIME = ['image/png', 'image/jpeg', 'image/gif', 'image/webp'];
/** 본문에 바로 보이게 내려 주는 형식. 영상은 브라우저가 구간 요청(Range)으로 재생한다. */
const INLINE_MIME = [...IMAGE_MIME, 'video/mp4', 'video/webm'];

/** 생략은 허용하지만, 값이 오면(null 포함) 검증한다. */
const IfPresent = () => ValidateIf((_, value) => value !== undefined);
const IfNotNull = () => ValidateIf((_, value) => value !== undefined && value !== null);

class UpdateTaskDto {
  @IfPresent() @trim @IsString() @IsNotEmpty() @MaxLength(500) title?: string;
  @IfPresent() @IsString() @MaxLength(100_000) description?: string;
  @IfPresent() @IsInt() statusId?: number;
  @IfNotNull() @IsInt() @Min(1) @Max(4) priority?: number | null;
  @IfNotNull() @Matches(/^\d{4}-\d{2}-\d{2}$/) @IsISO8601({ strict: true }) startDate?: string | null;
  @IfNotNull() @Matches(/^\d{4}-\d{2}-\d{2}$/) @IsISO8601({ strict: true }) dueDate?: string | null;
  @IfPresent() @IsArray() @IsInt({ each: true }) assigneeIds?: number[];
  @IfPresent() @IsArray() @IsInt({ each: true }) tagIds?: number[];
  @IfPresent() @IsBoolean() archived?: boolean;
  /** 필드 id → 값. null이면 값을 지운다. 값의 형식은 필드 종류에 따라 서비스가 검증한다. */
  @IfPresent() @IsObject() fields?: Record<string, unknown>;
}

/** 사용자가 고치기 시작할 때 보고 있던 값 */
class BaseDto {
  @IfPresent() @IsString() title?: string;
  @IfPresent() @IsString() description?: string;
  @IfPresent() @IsArray() @IsInt({ each: true }) assigneeIds?: number[];
  @IfPresent() @IsArray() @IsInt({ each: true }) tagIds?: number[];
}

class PatchTaskDto extends UpdateTaskDto {
  @IfPresent() @IsNotEmpty() @ValidateNested() @Type(() => BaseDto) base?: BaseDto;
}

class CreateTaskDto extends UpdateTaskDto {
  @trim @IsString() @IsNotEmpty() @MaxLength(500) declare title: string;
  @IsOptional() @IsInt() parentId?: number;
}

class MoveTaskDto {
  @IsInt() statusId: number;
  /** 이 태스크 바로 뒤에 놓는다. null이면 맨 앞. */
  @IfNotNull() @IsInt() afterId: number | null;
}

class MoveToListDto {
  @IsInt() listId: number;
}

class DependencyDto {
  @IsInt() dependsOnId: number;
}

class CommentDto {
  @trim @IsString() @IsNotEmpty() @MaxLength(100_000) body: string;
}

class ReactionDto {
  @IsString() @MaxLength(40) emoji: string;
  /** 달면 true, 떼면 false */
  @IsBoolean() on: boolean;
}

class ChecklistDto {
  @trim @IsString() @IsNotEmpty() @MaxLength(500) title: string;
}

class UpdateChecklistDto {
  @IfPresent() @trim @IsString() @IsNotEmpty() @MaxLength(500) title?: string;
  @IfPresent() @IsBoolean() done?: boolean;
}

/** 그사이 남이 더하거나 뺀 항목을 지키면서, 내가 더하고 뺀 것만 적용한다. */
const mergeIds = (current: number[], base: number[], next: number[]) =>
  [...current.filter((id) => next.includes(id) || !base.includes(id)), ...next.filter((id) => !base.includes(id) && !current.includes(id))];

/** 그림 문자(국기와 숫자 키 포함) 딱 하나인지 본다. */
const isEmoji = (text: string) => [...new Intl.Segmenter().segment(text)].length === 1 && /\p{Extended_Pictographic}|\p{Regional_Indicator}|\u20e3/u.test(text);

const URL_VALUE = /^https?:\/\/\S+$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** 필드 값을 검증해 저장할 JSON 문자열로 바꾼다. 비어 있으면 null(= 값 없음). */
function parseFieldValue(field: CustomField, raw: unknown): string | null {
  if (raw === null) return null;
  const bad = () => new BadRequestException(`Invalid value for ${field.name}`);
  switch (field.type) {
    case 'text':
      if (typeof raw !== 'string' || raw.length > 2000) throw bad();
      return raw === '' ? null : JSON.stringify(raw);
    case 'url':
      if (typeof raw !== 'string' || raw.length > 2000 || !URL_VALUE.test(raw)) throw bad();
      return JSON.stringify(raw);
    case 'number':
      if (typeof raw !== 'number' || !Number.isFinite(raw)) throw bad();
      return JSON.stringify(raw);
    case 'checkbox':
      if (typeof raw !== 'boolean') throw bad();
      return JSON.stringify(raw);
    case 'date':
      if (typeof raw !== 'string' || !DAY.test(raw) || new Date(`${raw}T00:00:00Z`).toISOString().slice(0, 10) !== raw) throw bad();
      return JSON.stringify(raw);
    case 'dropdown':
      if (!field.options.some((o) => o.id === raw)) throw bad();
      return JSON.stringify(raw);
  }
}

/** 활동 기록에 남길 사람이 읽는 값 */
function showFieldValue(field: CustomField, json: string) {
  const value = JSON.parse(json);
  if (field.type === 'dropdown') return field.options.find((o) => o.id === value)?.name ?? String(value);
  if (field.type === 'checkbox') return value ? 'checked' : 'unchecked';
  return String(value).slice(0, 200);
}

@Injectable()
export class TasksService {
  constructor(
    @InjectRepository(Task) private tasks: Repository<Task>,
    @InjectRepository(TaskList) private lists: Repository<TaskList>,
    @InjectRepository(TaskKeyAlias) private aliases: Repository<TaskKeyAlias>,
    @InjectRepository(Status) private statuses: Repository<Status>,
    @InjectRepository(Tag) private tags: Repository<Tag>,
    @InjectRepository(User) private users: Repository<User>,
    @InjectRepository(Comment) private comments: Repository<Comment>,
    @InjectRepository(Reaction) private reactions: Repository<Reaction>,
    @InjectRepository(Activity) private activities: Repository<Activity>,
    @InjectRepository(ChecklistItem) private checklist: Repository<ChecklistItem>,
    @InjectRepository(Attachment) private attachments: Repository<Attachment>,
    @InjectRepository(Dependency) private dependencies: Repository<Dependency>,
    @InjectRepository(CustomField) private customFields: Repository<CustomField>,
    @InjectRepository(FieldValue) private fieldValues: Repository<FieldValue>,
    private notifications: NotificationsService,
    private live: Live,
  ) {}

  private toSummary({ assignees, tags, attachments, description, waitingOn, ...task }: Task, fields: FieldValue[] = []) {
    return {
      ...task,
      fields: Object.fromEntries(fields.map((f) => [f.fieldId, JSON.parse(f.value)])),
      hasDescription: description !== '',
      assigneeIds: assignees.map((u) => u.id),
      tagIds: tags.map((t) => t.id),
      attachmentCount: attachments.length,
      waitingOnIds: waitingOn.map((d) => d.dependsOnId),
      blocked: waitingOn.some(({ dependsOn: t }) => !t.archived && t.status.type !== 'done' && t.status.type !== 'closed'),
      coverId: attachments.find((a) => IMAGE_MIME.includes(a.mime))?.id ?? null,
    };
  }

  async findByList(listId: number) {
    if (!(await this.lists.existsBy({ id: listId }))) throw new NotFoundException();
    const tasks = await this.tasks.find({
      where: { listId },
      relations: { assignees: true, tags: true, attachments: true, waitingOn: { dependsOn: { status: true } } },
      order: { position: 'ASC', id: 'ASC' },
    });
    const values = await this.fieldValues.find({ where: { task: { listId } } });
    const changes = await this.recentStatusChanges([listId]);
    return tasks.map((t) => ({ ...this.toSummary(t, values.filter((v) => v.taskId === t.id)), statusChange: changes.get(t.id) ?? null }));
  }

  /** 최근 24시간 안에 상태가 바뀐 태스크의 마지막 상태 변경 */
  private async recentStatusChanges(listIds: number[]) {
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const found = await this.activities.find({ where: { field: 'status', createdAt: MoreThan(since), task: { listId: In(listIds) } }, order: { id: 'ASC' } });
    return new Map(found.map(({ taskId, from, to, createdAt }) => [taskId, { from, to, createdAt }]));
  }

  /** Space에 속한 모든 리스트의 태스크를 합쳐 돌려준다. 리스트 순서, 그 안에서는 위치 순서다. */
  async findBySpace(spaceId: number) {
    const lists = await this.lists.find({ where: { spaceId }, select: { id: true }, order: { id: 'ASC' } });
    if (!lists.length && !(await this.statuses.existsBy({ spaceId }))) throw new NotFoundException();
    const listIds = lists.map((l) => l.id);
    if (!listIds.length) return [];
    const tasks = await this.tasks.find({
      where: { listId: In(listIds) },
      relations: { assignees: true, tags: true, attachments: true, waitingOn: { dependsOn: { status: true } } },
    });
    tasks.sort((x, y) => listIds.indexOf(x.listId) - listIds.indexOf(y.listId) || x.position - y.position || x.id - y.id);
    const values = await this.fieldValues.find({ where: { task: { listId: In(listIds) } } });
    const changes = await this.recentStatusChanges(listIds);
    return tasks.map((t) => ({ ...this.toSummary(t, values.filter((v) => v.taskId === t.id)), statusChange: changes.get(t.id) ?? null }));
  }

  private async load(id: number) {
    const task = await this.tasks.findOne({
      where: { id },
      relations: {
        assignees: true, tags: true, attachments: true, status: true, list: true, waitingOn: { dependsOn: { status: true } },
      },
    });
    if (!task) throw new NotFoundException();
    return task;
  }

  /** Space 접두어와 번호로 다음 태스크 ID를 만든다(예: POT-124). 접두어가 없는 Space면 null이다. */
  private nextKey(spaceId: number) {
    return this.tasks.manager.transaction(async (tx) => {
      const space = await tx.findOneBy(Space, { id: spaceId });
      if (!space?.prefix) return null;
      await tx.increment(Space, { id: spaceId }, 'taskSeq', 1);
      return `${space.prefix}-${(await tx.findOneByOrFail(Space, { id: spaceId })).taskSeq}`;
    });
  }

  /** 숫자 id, 태스크 ID(POT-123), 주소 코드 중 무엇으로든 태스크를 찾는다. 옮기기 전의 예전 ID도 열린다. */
  async idOf(key: string) {
    if (/^\d+$/.test(key)) return Number(key);
    const ref = key.toUpperCase();
    if (/^[A-Z]{2,6}-\d+$/.test(ref)) {
      const task = await this.tasks.findOne({ where: { key: ref }, select: { id: true } });
      const alias = task ? null : await this.aliases.findOneBy({ key: ref });
      const id = task?.id ?? alias?.taskId;
      if (id === undefined) throw new NotFoundException();
      return id;
    }
    const found = /^[a-z0-9]{5,6}$/.test(key) ? await this.tasks.findOne({ where: { code: key }, select: { id: true } }) : null;
    if (!found) throw new NotFoundException();
    return found.id;
  }

  async findOne(id: number) {
    const task = await this.load(id);
    const where = { taskId: id };
    const [comments, reactions, activities, checklist, blocking, values] = await Promise.all([
      this.comments.find({ where, order: { id: 'ASC' } }),
      this.reactions.find({ select: { commentId: true, userId: true, emoji: true }, where, order: { id: 'ASC' } }),
      this.activities.find({ where, order: { id: 'ASC' } }),
      this.checklist.find({ where, order: { id: 'ASC' } }),
      this.dependencies.find({ where: { dependsOnId: id }, relations: { task: true } }),
      this.fieldValues.findBy({ taskId: id }),
    ]);
    const link = ({ id, title, statusId, listId }: Task) => ({ id, title, statusId, listId });
    const { status: _status, list: _list, ...summary } = this.toSummary(task, values);
    return {
      ...summary, description: task.description, attachments: task.attachments, comments, reactions, activities, checklist,
      waitingOn: task.waitingOn.map((d) => link(d.dependsOn)), blocking: blocking.map((d) => link(d.task)),
    };
  }

  private log(taskId: number, userId: number, field: string, from: string | null, to: string | null) {
    return this.activities.insert({ taskId, userId, field, from, to });
  }

  private async statusIn(spaceId: number, id: number) {
    const status = await this.statuses.findOneBy({ id, spaceId });
    if (!status) throw new BadRequestException('Unknown status');
    return status;
  }

  private async nextPosition(listId: number, statusId: number) {
    return ((await this.tasks.maximum('position', { listId, statusId })) ?? 0) + 1;
  }

  async create(listId: number, dto: CreateTaskDto, user: User) {
    const list = await this.lists.findOneBy({ id: listId });
    if (!list) throw new NotFoundException();
    if (dto.parentId !== undefined) {
      const parent = await this.tasks.findOneBy({ id: dto.parentId, listId, parentId: IsNull() });
      if (!parent) throw new BadRequestException('Unknown parent task');
    }
    const status = dto.statusId
      ? await this.statusIn(list.spaceId, dto.statusId)
      : await this.statuses.findOneOrFail({ where: { spaceId: list.spaceId }, order: { position: 'ASC' } });
    const task = this.tasks.create({
      key: await this.nextKey(list.spaceId),
      listId, parentId: dto.parentId ?? null, statusId: status.id, title: dto.title,
      createdById: user.id, position: await this.nextPosition(listId, status.id), assignees: [], tags: [], waitingOn: [],
    });
    const { title: _title, parentId: _parentId, statusId: _statusId, fields, ...rest } = dto;
    await this.applyFields(task, list.spaceId, rest);
    const custom = await this.fieldChanges(list.spaceId, null, fields);
    await this.tasks.save(task);
    await this.writeFields(task.id, custom.writes);
    await this.log(task.id, user.id, 'created', null, null);
    this.live.changed({ listId });
    return this.findOne(task.id);
  }

  /** 필드 값 변경을 검증하고, 저장할 값과 활동 기록을 돌려준다. 저장은 태스크를 저장한 뒤 writeFields가 한다. */
  private async fieldChanges(spaceId: number, taskId: number | null, input: Record<string, unknown> | undefined) {
    const writes: { fieldId: number; value: string | null }[] = [];
    const changes: [field: string, from: string | null, to: string | null][] = [];
    if (!input) return { writes, changes };
    const fields = await this.customFields.findBy({ spaceId });
    const current = new Map((taskId === null ? [] : await this.fieldValues.findBy({ taskId })).map((v) => [v.fieldId, v.value]));
    for (const [key, raw] of Object.entries(input)) {
      const field = fields.find((f) => String(f.id) === key);
      if (!field) throw new BadRequestException('Unknown field');
      const value = parseFieldValue(field, raw);
      const before = current.get(field.id) ?? null;
      if (value === before) continue;
      writes.push({ fieldId: field.id, value });
      changes.push([`custom:${field.name}`, before && showFieldValue(field, before), value && showFieldValue(field, value)]);
    }
    return { writes, changes };
  }

  private async writeFields(taskId: number, writes: { fieldId: number; value: string | null }[]) {
    for (const { fieldId, value } of writes) {
      if (value === null) await this.fieldValues.delete({ taskId, fieldId });
      else await this.fieldValues.upsert({ taskId, fieldId, value }, ['taskId', 'fieldId']);
    }
  }

  /** 값을 검증해 태스크에 반영하고, 달라진 항목의 활동 기록을 돌려준다. */
  private async applyFields(task: Task, spaceId: number, dto: UpdateTaskDto) {
    const changes: [field: string, from: string | null, to: string | null][] = [];

    for (const field of ['title', 'startDate', 'dueDate'] as const) {
      const value = dto[field];
      if (value === undefined || value === task[field]) continue;
      changes.push([field, task[field] ?? null, value]);
      Object.assign(task, { [field]: value });
    }
    if (task.startDate && task.dueDate && task.startDate > task.dueDate) {
      throw new BadRequestException('Start date must not be after due date');
    }
    if (dto.description !== undefined && dto.description !== task.description) {
      changes.push(['description', null, null]);
      task.description = dto.description;
    }
    if (dto.priority !== undefined && dto.priority !== task.priority) {
      const label = (p: number | null | undefined) => (p ? PRIORITIES[p - 1] : null);
      changes.push(['priority', label(task.priority), label(dto.priority)]);
      task.priority = dto.priority;
    }
    if (dto.archived !== undefined && dto.archived !== task.archived) {
      changes.push(['archived', null, dto.archived ? 'yes' : null]);
      task.archived = dto.archived;
    }
    if (dto.assigneeIds) {
      const next = await this.users.findBy({ id: In(dto.assigneeIds) });
      if (next.length !== new Set(dto.assigneeIds).size) throw new BadRequestException('Unknown assignee');
      for (const u of next) if (!task.assignees.some((a) => a.id === u.id)) changes.push(['assignees', null, u.name]);
      for (const a of task.assignees) if (!next.some((u) => u.id === a.id)) changes.push(['assignees', a.name, null]);
      task.assignees = next;
    }
    if (dto.tagIds) {
      const next = await this.tags.findBy({ id: In(dto.tagIds), spaceId });
      if (next.length !== new Set(dto.tagIds).size) throw new BadRequestException('Unknown tag');
      for (const t of next) if (!task.tags.some((x) => x.id === t.id)) changes.push(['tags', null, t.name]);
      for (const x of task.tags) if (!next.some((t) => t.id === x.id)) changes.push(['tags', x.name, null]);
      task.tags = next;
    }
    return changes;
  }

  async update(id: number, { base, ...dto }: PatchTaskDto, user: User) {
    const task = await this.load(id);
    for (const field of ['title', 'description'] as const) {
      const [mine, seen, current] = [dto[field], base?.[field], task[field]];
      if (mine !== undefined && seen !== undefined && current !== seen && current !== mine) {
        throw new ConflictException({ message: 'Someone else changed this task', conflict: { field, current } });
      }
    }
    if (dto.assigneeIds && base?.assigneeIds) dto.assigneeIds = mergeIds(task.assignees.map((u) => u.id), base.assigneeIds, dto.assigneeIds);
    if (dto.tagIds && base?.tagIds) dto.tagIds = mergeIds(task.tags.map((t) => t.id), base.tagIds, dto.tagIds);
    const changes = await this.applyFields(task, task.list.spaceId, dto);
    if (dto.statusId !== undefined && dto.statusId !== task.statusId) {
      const status = await this.statusIn(task.list.spaceId, dto.statusId);
      changes.push(['status', task.status.name, status.name]);
      task.position = await this.nextPosition(task.listId, status.id);
      task.status = status;
      task.statusId = status.id;
    }
    const custom = await this.fieldChanges(task.list.spaceId, id, dto.fields);
    changes.push(...custom.changes);
    await this.tasks.save(task);
    await this.writeFields(id, custom.writes);
    for (const change of changes) await this.log(id, user.id, ...change);
    const moved = changes.find(([field]) => field === 'status');
    if (moved) await this.notifications.notify(task, user.id, { from: moved[1]!, to: moved[2]! });
    // 연결된 태스크는 다른 리스트에 있을 수 있고, 그 화면에도 이 태스크의 상태가 보인다.
    const linked = await this.dependencies.existsBy([{ taskId: id }, { dependsOnId: id }]);
    this.live.changed(linked ? {} : { listId: task.listId, taskId: id });
    return this.findOne(id);
  }

  async move(id: number, dto: MoveTaskDto, user: User) {
    if (dto.statusId !== (await this.load(id)).statusId) await this.update(id, { statusId: dto.statusId }, user);
    const task = await this.load(id);
    const column = await this.tasks.find({
      select: { id: true },
      where: { listId: task.listId, statusId: task.statusId },
      order: { position: 'ASC', id: 'ASC' },
    });
    const ids = column.map((t) => t.id).filter((x) => x !== id);
    // 그사이 기준 태스크가 다른 열로 갔거나 지워졌으면 맨 뒤에 놓는다.
    const at = dto.afterId == null ? 0 : ids.indexOf(dto.afterId) + 1 || ids.length;
    ids.splice(at, 0, id);
    await this.tasks.manager.transaction(async (tx) => {
      for (const [i, taskId] of ids.entries()) await tx.update(Task, taskId, { position: i + 1 });
    });
    this.live.changed({ listId: task.listId, taskId: id });
  }

  /** 서브태스크도 함께 옮긴다. 다른 Space라면 상태와 태그를 그 Space의 것으로 바꾼다. */
  async moveToList(id: number, listId: number, user: User) {
    const task = await this.load(id);
    if (task.parentId !== null) throw new BadRequestException('Move the parent task instead');
    const target = await this.lists.findOneBy({ id: listId });
    if (!target) throw new BadRequestException('Unknown list');
    if (listId === task.listId) return;
    const from = task.list.name;
    const oldStatus = task.status.name;
    const family = [task, ...await this.tasks.find({ where: { parentId: id }, relations: { status: true, tags: true }, order: { position: 'ASC' } })];
    if (target.spaceId !== task.list.spaceId) {
      const statuses = await this.statuses.find({ where: { spaceId: target.spaceId }, order: { position: 'ASC' } });
      const tags = new Map((await this.tags.findBy({ spaceId: target.spaceId })).map((t) => [t.name, t]));
      for (const { name, color } of family.flatMap((t) => t.tags)) {
        if (!tags.has(name)) tags.set(name, await this.tags.save({ spaceId: target.spaceId, name, color }));
      }
      for (const t of family) {
        t.status = statuses.find((s) => s.name === t.status.name) ?? statuses.find((s) => s.type === t.status.type) ?? statuses[0];
        t.statusId = t.status.id;
        t.tags = t.tags.map((x) => tags.get(x.name)!);
      }
    }
    const carry = target.spaceId !== task.list.spaceId ? await this.fieldCarryOver(task.list.spaceId, target.spaceId) : null;
    const crossSpace = target.spaceId !== task.list.spaceId;
    for (const [i, t] of family.entries()) {
      if (crossSpace) {
        // 다른 Space에서는 그 Space의 접두어와 번호를 새로 받는다. 예전 ID는 계속 열리게 남긴다.
        if (t.key) await this.aliases.save({ key: t.key, taskId: t.id });
        t.key = await this.nextKey(target.spaceId);
      }
      t.position = await this.nextPosition(listId, t.statusId) + i;
      t.list = target;
      t.listId = listId;
    }
    await this.tasks.save(family);
    if (carry) await this.carryFieldValues(family.map((t) => t.id), carry);
    await this.log(id, user.id, 'list', from, target.name);
    if (task.status.name !== oldStatus) {
      await this.log(id, user.id, 'status', oldStatus, task.status.name);
      await this.notifications.notify(task, user.id, { from: oldStatus, to: task.status.name });
    }
    this.live.changed();
  }

  /** 다른 Space로 옮길 때, 이름과 종류가 같은 필드로 값을 잇는다. 선택지는 이름으로 맞춘다. */
  private async fieldCarryOver(from: number, to: number) {
    const [olds, news] = await Promise.all([this.customFields.findBy({ spaceId: from }), this.customFields.findBy({ spaceId: to })]);
    return new Map(olds.flatMap((old) => {
      const match = news.find((n) => n.name === old.name && n.type === old.type);
      if (!match) return [];
      const options = new Map(old.options.flatMap((o) => { const m = match.options.find((x) => x.name === o.name); return m ? [[o.id, m.id] as const] : []; }));
      return [[old.id, { fieldId: match.id, type: old.type, options }] as const];
    }));
  }

  private async carryFieldValues(
    taskIds: number[], carry: Map<number, { fieldId: number; type: string; options: Map<number, number> }>,
  ) {
    const values = await this.fieldValues.findBy({ taskId: In(taskIds) });
    await this.fieldValues.delete({ taskId: In(taskIds) });
    const kept = values.flatMap(({ taskId, fieldId, value }) => {
      const to = carry.get(fieldId);
      if (!to) return [];
      if (to.type !== 'dropdown') return [{ taskId, fieldId: to.fieldId, value }];
      const option = to.options.get(JSON.parse(value));
      return option === undefined ? [] : [{ taskId, fieldId: to.fieldId, value: JSON.stringify(option) }];
    });
    if (kept.length) await this.fieldValues.insert(kept);
  }

  /** listIds: 이 사용자가 접근할 수 있는 리스트만 찾는다. */
  async search(q: string, listIds: number[]) {
    if (!listIds.length) return [];
    // 자소·초성 검색은 SQL로 표현할 수 없어, 제목만 읽어 여기서 거른다.
    const all = await this.tasks.createQueryBuilder('t').select(['t.id', 't.key', 't.title', 't.statusId', 't.listId'])
      .where('t.archived = 0 AND t.listId IN (:...listIds)', { listIds }).orderBy('t.id', 'DESC').getMany();
    const ref = q.trim().toLowerCase();
    return all.filter((t) => matchesText(t.title, q) || (ref !== '' && (t.key ?? '').toLowerCase().includes(ref))).slice(0, 20);
  }

  async addDependency(taskId: number, dependsOnId: number, user: User) {
    const { waitingOn } = await this.load(taskId);
    const target = await this.tasks.findOneBy({ id: dependsOnId });
    if (!target) throw new BadRequestException('Unknown task');
    if (waitingOn.some((d) => d.dependsOnId === dependsOnId)) return;
    const all = await this.dependencies.find();
    const upstream = new Set([dependsOnId]);
    for (const id of upstream) for (const d of all) if (d.taskId === id) upstream.add(d.dependsOnId);
    if (upstream.has(taskId)) throw new BadRequestException('Tasks cannot wait on each other');
    await this.dependencies.insert({ taskId, dependsOnId });
    await this.log(taskId, user.id, 'waitingOn', null, target.title);
    this.live.changed();
  }

  async removeDependency(taskId: number, dependsOnId: number, user: User) {
    const found = await this.dependencies.findOne({ where: { taskId, dependsOnId }, relations: { dependsOn: true } });
    if (!found) throw new NotFoundException();
    await this.dependencies.delete({ taskId, dependsOnId });
    await this.log(taskId, user.id, 'waitingOn', found.dependsOn.title, null);
    this.live.changed();
  }

  async addComment(taskId: number, body: string, user: User) {
    const task = await this.load(taskId);
    const comment = await this.comments.save({ taskId, userId: user.id, body });
    await this.notifications.notify(task, user.id, { commentId: comment.id });
    this.live.changed({ taskId });
    return comment;
  }

  private async ownComment(id: number, user: User) {
    const comment = await this.comments.findOneBy({ id });
    if (!comment) throw new NotFoundException();
    if (comment.userId !== user.id) throw new ForbiddenException();
    return comment;
  }

  async updateComment(id: number, body: string, user: User) {
    const comment = await this.ownComment(id, user);
    if (body === comment.body) return;
    await this.comments.update(id, { body, editedAt: new Date() });
    this.live.changed({ taskId: comment.taskId });
  }

  async removeComment(id: number, user: User) {
    const comment = await this.ownComment(id, user);
    await this.comments.delete(id);
    this.live.changed({ taskId: comment.taskId });
  }

  /** 태스크 설명에 반응을 달거나 뗀다. */
  async reactToTask(taskId: number, dto: ReactionDto, user: User) {
    await this.load(taskId);
    await this.react(taskId, null, dto, user);
  }

  async reactToComment(id: number, dto: ReactionDto, user: User) {
    const comment = await this.comments.findOneBy({ id });
    if (!comment) throw new NotFoundException();
    await this.react(comment.taskId, id, dto, user);
  }

  private async react(taskId: number, commentId: number | null, { emoji, on }: ReactionDto, user: User) {
    if (!isEmoji(emoji)) throw new BadRequestException('Unknown emoji');
    if (on) await this.reactions.createQueryBuilder().insert().values({ taskId, commentId, userId: user.id, emoji }).orIgnore().execute();
    else await this.reactions.delete({ taskId, commentId: commentId ?? IsNull(), userId: user.id, emoji });
    this.live.changed({ taskId });
  }

  async addChecklistItem(taskId: number, title: string) {
    await this.load(taskId);
    const item = await this.checklist.save({ taskId, title });
    this.live.changed({ taskId });
    return item;
  }

  async updateChecklistItem(id: number, dto: UpdateChecklistDto) {
    const item = await this.checklist.findOneBy({ id });
    if (!item) throw new NotFoundException();
    await this.checklist.update({ id }, dto);
    this.live.changed({ taskId: item.taskId });
  }

  async removeChecklistItem(id: number) {
    const item = await this.checklist.findOneBy({ id });
    if (!item) throw new NotFoundException();
    await this.checklist.delete(id);
    this.live.changed({ taskId: item.taskId });
  }

  async addAttachment(taskId: number, file: Express.Multer.File, user: User) {
    const { listId } = await this.load(taskId);
    // multer는 파일명을 latin1로 해석하므로 한글 이름을 복원한다.
    const name = Buffer.from(file.originalname, 'latin1').toString('utf8');
    const { id } = await this.attachments.save({
      taskId, userId: user.id, name, mime: file.mimetype, size: file.size, file: file.filename,
    });
    await this.log(taskId, user.id, 'attachment', null, name);
    this.live.changed({ listId, taskId });
    return this.attachments.findOneByOrFail({ id });
  }

  async attachmentFile(id: number) {
    const found = await this.attachments.findOne({
      select: { id: true, name: true, mime: true, file: true }, where: { id },
    });
    if (!found) throw new NotFoundException();
    return found;
  }
}

const upload = FileInterceptor('file', {
  storage: diskStorage({ destination: uploadDir, filename: (_req, _file, cb) => cb(null, randomUUID()) }),
  limits: { fileSize: 20 * 1024 * 1024 },
});

/** 요청 본문이 가리키는 대상이 없거나 볼 수 없으면 잘못된 요청이다. */
const unknown = (message: string) => (error: unknown) => {
  throw error instanceof NotFoundException ? new BadRequestException(message) : error;
};

@Controller()
export class TasksController {
  constructor(private service: TasksService, private spaces: SpacesService, private access: AccessService) {}

  @Get('lists/:id/tasks')
  async findByList(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: User) {
    await this.access.guard(user, 'list', id, 'viewer');
    return this.service.findByList(id);
  }

  @Get('spaces/:id/tasks')
  async findBySpace(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: User) {
    await this.access.guard(user, 'space', id, 'viewer');
    return this.service.findBySpace(id);
  }

  @Post('lists/:id/tasks')
  async create(@Param('id', ParseIntPipe) id: number, @Body() dto: CreateTaskDto, @CurrentUser() user: User) {
    await this.access.guard(user, 'list', id, 'editor');
    return this.service.create(id, dto, user);
  }

  @Get('tasks')
  async search(@Query('q') q: string | undefined, @CurrentUser() user: User) {
    return this.service.search(String(q ?? ''), await this.access.listIds(user));
  }

  /** 숫자 id나 5자리 코드 어느 쪽으로도 찾는다. */
  @Get('tasks/:id')
  async findOne(@Param('id') key: string, @CurrentUser() user: User) {
    const id = await this.service.idOf(key);
    await this.access.guard(user, 'task', id, 'viewer');
    return this.service.findOne(id);
  }

  @Patch('tasks/:id')
  async update(@Param('id', ParseIntPipe) id: number, @Body() dto: PatchTaskDto, @CurrentUser() user: User) {
    await this.access.guard(user, 'task', id, 'editor');
    return this.service.update(id, dto, user);
  }

  @Patch('tasks/:id/move') @HttpCode(204)
  async move(@Param('id', ParseIntPipe) id: number, @Body() dto: MoveTaskDto, @CurrentUser() user: User) {
    await this.access.guard(user, 'task', id, 'editor');
    return this.service.move(id, dto, user);
  }

  @Patch('tasks/:id/list') @HttpCode(204)
  async moveToList(@Param('id', ParseIntPipe) id: number, @Body() dto: MoveToListDto, @CurrentUser() user: User) {
    await this.access.guard(user, 'task', id, 'editor');
    await this.access.guard(user, 'list', dto.listId, 'editor').catch(unknown('Unknown list'));
    return this.service.moveToList(id, dto.listId, user);
  }

  @Post('tasks/:id/dependencies') @HttpCode(204)
  async addDependency(@Param('id', ParseIntPipe) id: number, @Body() dto: DependencyDto, @CurrentUser() user: User) {
    await this.access.guard(user, 'task', id, 'editor');
    await this.access.guard(user, 'task', dto.dependsOnId, 'viewer').catch(unknown('Unknown task'));
    return this.service.addDependency(id, dto.dependsOnId, user);
  }

  @Delete('tasks/:id/dependencies/:dependsOnId') @HttpCode(204)
  async removeDependency(
    @Param('id', ParseIntPipe) id: number, @Param('dependsOnId', ParseIntPipe) dependsOnId: number, @CurrentUser() user: User,
  ) {
    await this.access.guard(user, 'task', id, 'editor');
    return this.service.removeDependency(id, dependsOnId, user);
  }

  @Delete('tasks/:id') @HttpCode(204)
  async remove(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: User) {
    await this.access.guard(user, 'task', id, 'editor');
    return this.spaces.removeTask(id);
  }

  @Post('tasks/:id/comments')
  async addComment(@Param('id', ParseIntPipe) id: number, @Body() dto: CommentDto, @CurrentUser() user: User) {
    await this.access.guard(user, 'task', id, 'editor');
    return this.service.addComment(id, dto.body, user);
  }

  @Patch('comments/:id') @HttpCode(204)
  async updateComment(@Param('id', ParseIntPipe) id: number, @Body() dto: CommentDto, @CurrentUser() user: User) {
    await this.access.guard(user, 'comment', id, 'editor');
    return this.service.updateComment(id, dto.body, user);
  }

  @Delete('comments/:id') @HttpCode(204)
  async removeComment(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: User) {
    await this.access.guard(user, 'comment', id, 'editor');
    return this.service.removeComment(id, user);
  }

  @Put('tasks/:id/reactions') @HttpCode(204)
  async reactToTask(@Param('id', ParseIntPipe) id: number, @Body() dto: ReactionDto, @CurrentUser() user: User) {
    await this.access.guard(user, 'task', id, 'editor');
    return this.service.reactToTask(id, dto, user);
  }

  @Put('comments/:id/reactions') @HttpCode(204)
  async reactToComment(@Param('id', ParseIntPipe) id: number, @Body() dto: ReactionDto, @CurrentUser() user: User) {
    await this.access.guard(user, 'comment', id, 'editor');
    return this.service.reactToComment(id, dto, user);
  }

  @Post('tasks/:id/checklist')
  async addChecklistItem(@Param('id', ParseIntPipe) id: number, @Body() dto: ChecklistDto, @CurrentUser() user: User) {
    await this.access.guard(user, 'task', id, 'editor');
    return this.service.addChecklistItem(id, dto.title);
  }

  @Patch('checklist/:id') @HttpCode(204)
  async updateChecklistItem(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateChecklistDto, @CurrentUser() user: User) {
    await this.access.guard(user, 'checklist', id, 'editor');
    return this.service.updateChecklistItem(id, dto);
  }

  @Delete('checklist/:id') @HttpCode(204)
  async removeChecklistItem(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: User) {
    await this.access.guard(user, 'checklist', id, 'editor');
    return this.service.removeChecklistItem(id);
  }

  @Post('tasks/:id/attachments') @UseInterceptors(upload)
  async addAttachment(
    @Param('id', ParseIntPipe) id: number,
    @UploadedFile() file: Express.Multer.File | undefined,
    @CurrentUser() user: User,
  ) {
    if (!file) throw new BadRequestException('file is required');
    try {
      await this.access.guard(user, 'task', id, 'editor');
      return await this.service.addAttachment(id, file, user);
    } catch (error) {
      await unlink(file.path);
      throw error;
    }
  }

  @Get('attachments/:id')
  async download(@Param('id', ParseIntPipe) id: number, @Res() res: Response, @CurrentUser() user: User) {
    await this.access.guard(user, 'attachment', id, 'viewer');
    const { name, mime, file } = await this.service.attachmentFile(id);
    const inline = INLINE_MIME.includes(mime);
    res.attachment(name);
    if (inline) res.setHeader('Content-Disposition', 'inline');
    res.setHeader('Content-Type', inline ? mime : 'application/octet-stream');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.sendFile(file, { root: uploadDir });
  }

  @Delete('attachments/:id') @HttpCode(204)
  async removeAttachment(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: User) {
    await this.access.guard(user, 'attachment', id, 'editor');
    return this.spaces.removeAttachment(id);
  }
}
