import {
  BadRequestException, Body, ConflictException, Controller, Delete, ForbiddenException, Get, HttpCode, Injectable,
  NotFoundException, Param, ParseIntPipe, Patch, Post, Query, Res, UploadedFile, UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { InjectRepository } from '@nestjs/typeorm';
import { Type } from 'class-transformer';
import {
  IsArray, IsBoolean, IsInt, IsISO8601, IsNotEmpty, IsOptional, IsString, Matches, Max, MaxLength, Min,
  ValidateIf, ValidateNested,
} from 'class-validator';
import type { Response } from 'express';
import { diskStorage } from 'multer';
import { randomUUID } from 'node:crypto';
import { unlink } from 'node:fs/promises';
import { In, IsNull, Repository } from 'typeorm';
import { CurrentUser } from './auth.js';
import { uploadDir } from './config.js';
import { Activity, Attachment, ChecklistItem, Comment, Dependency, Status, Tag, Task, TaskList, User } from './entities.js';
import { Live } from './live.js';
import { SpacesService } from './spaces.js';
import { trim } from './util.js';

const PRIORITIES = ['Urgent', 'High', 'Normal', 'Low'];
/** 브라우저에서 바로 열어도 스크립트가 실행되지 않는 형식만 inline으로 보낸다. */
const INLINE_MIME = ['image/png', 'image/jpeg', 'image/gif', 'image/webp'];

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
  @trim @IsString() @IsNotEmpty() @MaxLength(20_000) body: string;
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

@Injectable()
export class TasksService {
  constructor(
    @InjectRepository(Task) private tasks: Repository<Task>,
    @InjectRepository(TaskList) private lists: Repository<TaskList>,
    @InjectRepository(Status) private statuses: Repository<Status>,
    @InjectRepository(Tag) private tags: Repository<Tag>,
    @InjectRepository(User) private users: Repository<User>,
    @InjectRepository(Comment) private comments: Repository<Comment>,
    @InjectRepository(Activity) private activities: Repository<Activity>,
    @InjectRepository(ChecklistItem) private checklist: Repository<ChecklistItem>,
    @InjectRepository(Attachment) private attachments: Repository<Attachment>,
    @InjectRepository(Dependency) private dependencies: Repository<Dependency>,
    private live: Live,
  ) {}

  private toSummary({ assignees, tags, attachments, description, waitingOn, ...task }: Task) {
    return {
      ...task,
      hasDescription: description !== '',
      assigneeIds: assignees.map((u) => u.id),
      tagIds: tags.map((t) => t.id),
      attachmentCount: attachments.length,
      waitingOnIds: waitingOn.map((d) => d.dependsOnId),
      blocked: waitingOn.some(({ dependsOn: t }) => !t.archived && t.status.type !== 'done' && t.status.type !== 'closed'),
      coverId: attachments.find((a) => INLINE_MIME.includes(a.mime))?.id ?? null,
    };
  }

  async findByList(listId: number) {
    if (!(await this.lists.existsBy({ id: listId }))) throw new NotFoundException();
    const tasks = await this.tasks.find({
      where: { listId },
      relations: { assignees: true, tags: true, attachments: true, waitingOn: { dependsOn: { status: true } } },
      order: { position: 'ASC', id: 'ASC' },
    });
    return tasks.map((t) => this.toSummary(t));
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

  async findOne(id: number) {
    const task = await this.load(id);
    const where = { taskId: id };
    const [comments, activities, checklist, blocking] = await Promise.all([
      this.comments.find({ where, order: { id: 'ASC' } }),
      this.activities.find({ where, order: { id: 'ASC' } }),
      this.checklist.find({ where, order: { id: 'ASC' } }),
      this.dependencies.find({ where: { dependsOnId: id }, relations: { task: true } }),
    ]);
    const link = ({ id, title, statusId, listId }: Task) => ({ id, title, statusId, listId });
    const { status: _status, list: _list, ...summary } = this.toSummary(task);
    return {
      ...summary, description: task.description, attachments: task.attachments, comments, activities, checklist,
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
      listId, parentId: dto.parentId ?? null, statusId: status.id, title: dto.title,
      createdById: user.id, position: await this.nextPosition(listId, status.id), assignees: [], tags: [], waitingOn: [],
    });
    const { title: _title, parentId: _parentId, statusId: _statusId, ...rest } = dto;
    await this.applyFields(task, list.spaceId, rest);
    await this.tasks.save(task);
    await this.log(task.id, user.id, 'created', null, null);
    this.live.changed({ listId });
    return this.findOne(task.id);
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
    await this.tasks.save(task);
    for (const change of changes) await this.log(id, user.id, ...change);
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
    for (const [i, t] of family.entries()) {
      t.position = await this.nextPosition(listId, t.statusId) + i;
      t.list = target;
      t.listId = listId;
    }
    await this.tasks.save(family);
    await this.log(id, user.id, 'list', from, target.name);
    if (task.status.name !== oldStatus) await this.log(id, user.id, 'status', oldStatus, task.status.name);
    this.live.changed();
  }

  search(q: string) {
    return this.tasks.createQueryBuilder('t').select(['t.id', 't.title', 't.statusId', 't.listId'])
      .where('t.archived = 0 AND INSTR(LOWER(t.title), :q) > 0', { q: q.trim().toLowerCase() })
      .orderBy('t.id', 'DESC').limit(20).getMany();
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
    await this.load(taskId);
    const comment = await this.comments.save({ taskId, userId: user.id, body });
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

@Controller()
export class TasksController {
  constructor(private service: TasksService, private spaces: SpacesService) {}

  @Get('lists/:id/tasks')
  findByList(@Param('id', ParseIntPipe) id: number) { return this.service.findByList(id); }

  @Post('lists/:id/tasks')
  create(@Param('id', ParseIntPipe) id: number, @Body() dto: CreateTaskDto, @CurrentUser() user: User) {
    return this.service.create(id, dto, user);
  }

  @Get('tasks')
  search(@Query('q') q?: string) { return this.service.search(String(q ?? '')); }

  @Get('tasks/:id')
  findOne(@Param('id', ParseIntPipe) id: number) { return this.service.findOne(id); }

  @Patch('tasks/:id')
  update(@Param('id', ParseIntPipe) id: number, @Body() dto: PatchTaskDto, @CurrentUser() user: User) {
    return this.service.update(id, dto, user);
  }

  @Patch('tasks/:id/move') @HttpCode(204)
  move(@Param('id', ParseIntPipe) id: number, @Body() dto: MoveTaskDto, @CurrentUser() user: User) {
    return this.service.move(id, dto, user);
  }

  @Patch('tasks/:id/list') @HttpCode(204)
  moveToList(@Param('id', ParseIntPipe) id: number, @Body() dto: MoveToListDto, @CurrentUser() user: User) {
    return this.service.moveToList(id, dto.listId, user);
  }

  @Post('tasks/:id/dependencies') @HttpCode(204)
  addDependency(@Param('id', ParseIntPipe) id: number, @Body() dto: DependencyDto, @CurrentUser() user: User) {
    return this.service.addDependency(id, dto.dependsOnId, user);
  }

  @Delete('tasks/:id/dependencies/:dependsOnId') @HttpCode(204)
  removeDependency(
    @Param('id', ParseIntPipe) id: number, @Param('dependsOnId', ParseIntPipe) dependsOnId: number, @CurrentUser() user: User,
  ) {
    return this.service.removeDependency(id, dependsOnId, user);
  }

  @Delete('tasks/:id') @HttpCode(204)
  remove(@Param('id', ParseIntPipe) id: number) { return this.spaces.removeTask(id); }

  @Post('tasks/:id/comments')
  addComment(@Param('id', ParseIntPipe) id: number, @Body() dto: CommentDto, @CurrentUser() user: User) {
    return this.service.addComment(id, dto.body, user);
  }

  @Patch('comments/:id') @HttpCode(204)
  updateComment(@Param('id', ParseIntPipe) id: number, @Body() dto: CommentDto, @CurrentUser() user: User) {
    return this.service.updateComment(id, dto.body, user);
  }

  @Delete('comments/:id') @HttpCode(204)
  removeComment(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: User) {
    return this.service.removeComment(id, user);
  }

  @Post('tasks/:id/checklist')
  addChecklistItem(@Param('id', ParseIntPipe) id: number, @Body() dto: ChecklistDto) {
    return this.service.addChecklistItem(id, dto.title);
  }

  @Patch('checklist/:id') @HttpCode(204)
  updateChecklistItem(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateChecklistDto) {
    return this.service.updateChecklistItem(id, dto);
  }

  @Delete('checklist/:id') @HttpCode(204)
  removeChecklistItem(@Param('id', ParseIntPipe) id: number) { return this.service.removeChecklistItem(id); }

  @Post('tasks/:id/attachments') @UseInterceptors(upload)
  async addAttachment(
    @Param('id', ParseIntPipe) id: number,
    @UploadedFile() file: Express.Multer.File | undefined,
    @CurrentUser() user: User,
  ) {
    if (!file) throw new BadRequestException('file is required');
    try {
      return await this.service.addAttachment(id, file, user);
    } catch (error) {
      await unlink(file.path);
      throw error;
    }
  }

  @Get('attachments/:id')
  async download(@Param('id', ParseIntPipe) id: number, @Res() res: Response) {
    const { name, mime, file } = await this.service.attachmentFile(id);
    const inline = INLINE_MIME.includes(mime);
    res.attachment(name);
    if (inline) res.setHeader('Content-Disposition', 'inline');
    res.setHeader('Content-Type', inline ? mime : 'application/octet-stream');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.sendFile(file, { root: uploadDir });
  }

  @Delete('attachments/:id') @HttpCode(204)
  removeAttachment(@Param('id', ParseIntPipe) id: number) { return this.spaces.removeAttachment(id); }
}
