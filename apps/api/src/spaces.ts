import {
  BadRequestException, Body, Controller, Delete, Get, HttpCode, Injectable, NotFoundException, Param,
  ParseIntPipe, Patch, Post, Query,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsHexColor, IsIn, IsInt, IsNotEmpty, IsOptional, IsString, MaxLength, Min } from 'class-validator';
import { unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { FindOptionsWhere, Repository } from 'typeorm';
import { uploadDir } from './config.js';
import { Attachment, Space, Status, StatusType, Tag, Task, TaskList } from './entities.js';
import { Live } from './live.js';
import { trim } from './util.js';

const DEFAULT_STATUSES: [string, string, StatusType][] = [
  ['아이디어', '#838383', 'open'],
  ['작업 보류', '#646464', 'active'],
  ['할일', '#646464', 'active'],
  ['작업대기', '#5a43d6', 'active'],
  ['진행중', '#5a43d6', 'active'],
  ['완료', '#b9332c', 'done'],
  ['중단', '#2c52a8', 'done'],
  ['종료', '#30915b', 'closed'],
];

class NameDto {
  @trim @IsString() @IsNotEmpty() @MaxLength(100) name: string;
}

class SpaceDto extends NameDto {
  @IsOptional() @IsHexColor() color?: string;
}

class TagDto extends NameDto {
  @IsHexColor() color: string;
}

class StatusDto extends TagDto {
  @IsIn(['active', 'done']) type: StatusType;
}

class UpdateStatusDto {
  @IsOptional() @trim @IsString() @IsNotEmpty() @MaxLength(100) name?: string;
  @IsOptional() @IsHexColor() color?: string;
  /** Space 안에서의 순서(0부터). 같은 종류의 상태끼리만 자리를 바꾼다. */
  @IsOptional() @IsInt() @Min(0) position?: number;
}

const TYPE_ORDER: StatusType[] = ['open', 'active', 'done', 'closed'];

@Injectable()
export class SpacesService {
  constructor(
    @InjectRepository(Space) private spaces: Repository<Space>,
    @InjectRepository(Status) private statuses: Repository<Status>,
    @InjectRepository(TaskList) private lists: Repository<TaskList>,
    @InjectRepository(Tag) private tags: Repository<Tag>,
    @InjectRepository(Task) private tasks: Repository<Task>,
    @InjectRepository(Attachment) private attachments: Repository<Attachment>,
    private live: Live,
  ) {}

  async findAll() {
    const spaces = await this.spaces.find({
      relations: { statuses: true, lists: true, tags: true },
      order: { id: 'ASC', statuses: { position: 'ASC' }, lists: { id: 'ASC' }, tags: { id: 'ASC' } },
    });
    const counts = await this.tasks
      .createQueryBuilder('t').innerJoin('t.status', 's')
      .select('t.listId', 'listId').addSelect('COUNT(*)', 'count')
      .where("s.type != 'closed' AND t.parentId IS NULL AND t.archived = 0").groupBy('t.listId')
      .getRawMany<{ listId: number; count: number }>();
    const countOf = new Map(counts.map((c) => [c.listId, Number(c.count)]));
    return spaces.map((s) => ({
      ...s,
      lists: s.lists.map((l) => ({ ...l, taskCount: countOf.get(l.id) ?? 0 })),
    }));
  }

  async create(dto: SpaceDto) {
    const space = await this.spaces.save({ name: dto.name, color: dto.color ?? '#5a43d6' });
    await this.statuses.insert(
      DEFAULT_STATUSES.map(([name, color, type], position) => ({ spaceId: space.id, name, color, type, position })),
    );
    await this.lists.insert({ spaceId: space.id, name: 'List' });
    this.live.changed();
    return space;
  }

  async ensureDefault() {
    if ((await this.spaces.count()) === 0) await this.create({ name: 'My Space' });
  }

  async rename(repo: 'spaces' | 'lists', id: number, dto: SpaceDto) {
    const target = this[repo] as Repository<Space | TaskList>;
    const { affected } = await target.update({ id }, dto);
    if (!affected) throw new NotFoundException();
    this.live.changed();
  }

  async createList(spaceId: number, name: string) {
    if (!(await this.spaces.existsBy({ id: spaceId }))) throw new NotFoundException();
    const list = await this.lists.save({ spaceId, name });
    this.live.changed();
    return list;
  }

  async createTag(spaceId: number, dto: TagDto) {
    if (!(await this.spaces.existsBy({ id: spaceId }))) throw new NotFoundException();
    if (await this.tags.existsBy({ spaceId, name: dto.name })) throw new BadRequestException('Tag already exists');
    const tag = await this.tags.save({ spaceId, ...dto });
    this.live.changed();
    return tag;
  }

  private async statusNameFree(spaceId: number, name: string, exceptId?: number) {
    const found = await this.statuses.findOneBy({ spaceId, name });
    if (found && found.id !== exceptId) throw new BadRequestException('Status already exists');
  }

  private async renumber(statuses: Status[]) {
    const sorted = statuses.toSorted((a, b) => TYPE_ORDER.indexOf(a.type) - TYPE_ORDER.indexOf(b.type));
    for (const [position, { id }] of sorted.entries()) await this.statuses.update(id, { position });
  }

  async createStatus(spaceId: number, dto: StatusDto) {
    if (!(await this.spaces.existsBy({ id: spaceId }))) throw new NotFoundException();
    await this.statusNameFree(spaceId, dto.name);
    const { id } = await this.statuses.save({ spaceId, ...dto, position: 0 });
    const all = await this.statuses.find({ where: { spaceId }, order: { position: 'ASC' } });
    await this.renumber([...all.filter((s) => s.id !== id), all.find((s) => s.id === id)!]);
    this.live.changed();
    return this.statuses.findOneByOrFail({ id });
  }

  async updateStatus(id: number, { position, ...dto }: UpdateStatusDto) {
    const status = await this.statuses.findOneBy({ id });
    if (!status) throw new NotFoundException();
    if (dto.name) await this.statusNameFree(status.spaceId, dto.name, id);
    await this.statuses.save({ ...status, ...dto });
    if (position !== undefined) {
      const others = await this.statuses.find({ where: { spaceId: status.spaceId }, order: { position: 'ASC' } });
      await this.renumber(others.filter((s) => s.id !== id).toSpliced(position, 0, status));
    }
    this.live.changed();
  }

  /** 상태를 지우면 그 안의 태스크도 CASCADE로 지워지므로 먼저 다른 상태로 옮긴다. */
  async removeStatus(id: number, moveTo: number) {
    const status = await this.statuses.findOneBy({ id });
    if (!status) throw new NotFoundException();
    if (status.type === 'open' || status.type === 'closed') throw new BadRequestException('A Space needs its first and closed statuses');
    if (moveTo === id || !(await this.statuses.existsBy({ id: moveTo, spaceId: status.spaceId }))) throw new BadRequestException('Unknown status');
    await this.statuses.manager.transaction(async (tx) => {
      const last = (await tx.maximum(Task, 'position', { statusId: moveTo })) ?? 0;
      await tx.update(Task, { statusId: id }, { statusId: moveTo, position: () => `position + ${Number(last)}` });
      await tx.delete(Status, id);
    });
    this.live.changed();
  }

  removeSpace(id: number) {
    return this.removeWithFiles(this.spaces, id, [{ task: { list: { spaceId: id } } }]);
  }

  removeList(id: number) {
    return this.removeWithFiles(this.lists, id, [{ task: { listId: id } }]);
  }

  removeTask(id: number) {
    return this.removeWithFiles(this.tasks, id, [{ taskId: id }, { task: { parentId: id } }]);
  }

  removeAttachment(id: number) {
    return this.removeWithFiles(this.attachments, id, [{ id }]);
  }

  /** DB 행은 CASCADE로 지워지므로, 함께 사라질 첨부의 실제 파일을 먼저 찾아 둔다. */
  private async removeWithFiles(
    repo: Repository<Space> | Repository<TaskList> | Repository<Task> | Repository<Attachment>,
    id: number,
    where: FindOptionsWhere<Attachment>[],
  ) {
    const files = await this.attachments.find({ select: { id: true, file: true }, where });
    const { affected } = await repo.delete(id);
    if (!affected) throw new NotFoundException();
    this.live.changed();
    await Promise.allSettled(files.map((f) => unlink(join(uploadDir, f.file))));
  }
}

@Controller()
export class SpacesController {
  constructor(private service: SpacesService) {}

  @Get('spaces') findAll() { return this.service.findAll(); }
  @Post('spaces') create(@Body() dto: SpaceDto) { return this.service.create(dto); }

  @Patch('spaces/:id') @HttpCode(204)
  renameSpace(@Param('id', ParseIntPipe) id: number, @Body() dto: SpaceDto) {
    return this.service.rename('spaces', id, dto);
  }

  @Delete('spaces/:id') @HttpCode(204)
  removeSpace(@Param('id', ParseIntPipe) id: number) { return this.service.removeSpace(id); }

  @Post('spaces/:id/lists')
  createList(@Param('id', ParseIntPipe) id: number, @Body() dto: NameDto) {
    return this.service.createList(id, dto.name);
  }

  @Post('spaces/:id/tags')
  createTag(@Param('id', ParseIntPipe) id: number, @Body() dto: TagDto) { return this.service.createTag(id, dto); }

  @Post('spaces/:id/statuses')
  createStatus(@Param('id', ParseIntPipe) id: number, @Body() dto: StatusDto) { return this.service.createStatus(id, dto); }

  @Patch('statuses/:id') @HttpCode(204)
  updateStatus(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateStatusDto) { return this.service.updateStatus(id, dto); }

  @Delete('statuses/:id') @HttpCode(204)
  removeStatus(@Param('id', ParseIntPipe) id: number, @Query('moveTo', ParseIntPipe) moveTo: number) {
    return this.service.removeStatus(id, moveTo);
  }

  @Patch('lists/:id') @HttpCode(204)
  renameList(@Param('id', ParseIntPipe) id: number, @Body() dto: NameDto) {
    return this.service.rename('lists', id, dto);
  }

  @Delete('lists/:id') @HttpCode(204)
  removeList(@Param('id', ParseIntPipe) id: number) { return this.service.removeList(id); }
}
