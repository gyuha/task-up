import {
  BadRequestException, Body, Controller, Delete, Get, HttpCode, Injectable, NotFoundException, Param,
  ParseIntPipe, Patch, Post, Query,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Type } from 'class-transformer';
import { IsArray, IsHexColor, IsIn, IsInt, IsNotEmpty, IsOptional, IsString, MaxLength, Min, ValidateNested } from 'class-validator';
import { unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { FindOptionsWhere, In, Repository } from 'typeorm';
import { uploadDir } from './config.js';
import {
  Attachment, CustomField, FIELD_TYPES, FieldType, FieldValue, Space, Status, StatusType, Tag, Task, TaskList,
} from './entities.js';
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

class UpdateTagDto {
  @IsOptional() @trim @IsString() @IsNotEmpty() @MaxLength(100) name?: string;
  @IsOptional() @IsHexColor() color?: string;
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

class OptionDto {
  @IsOptional() @IsInt() id?: number;
  @trim @IsString() @IsNotEmpty() @MaxLength(100) name: string;
  @IsHexColor() color: string;
}

class FieldDto extends NameDto {
  @IsIn(FIELD_TYPES) type: FieldType;
  @IsOptional() @IsArray() @ValidateNested({ each: true }) @Type(() => OptionDto) options?: OptionDto[];
}

class UpdateFieldDto {
  @IsOptional() @trim @IsString() @IsNotEmpty() @MaxLength(100) name?: string;
  @IsOptional() @IsInt() @Min(0) position?: number;
  /** 전체 목록. id가 있으면 기존 선택지, 없으면 새 선택지다. 빠진 선택지의 값은 지워진다. */
  @IsOptional() @IsArray() @ValidateNested({ each: true }) @Type(() => OptionDto) options?: OptionDto[];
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
    @InjectRepository(CustomField) private fields: Repository<CustomField>,
    @InjectRepository(FieldValue) private fieldValues: Repository<FieldValue>,
    private live: Live,
  ) {}

  async findAll() {
    const spaces = await this.spaces.find({
      relations: { statuses: true, lists: true, tags: true, fields: true },
      order: { id: 'ASC', statuses: { position: 'ASC' }, lists: { id: 'ASC' }, tags: { id: 'ASC' }, fields: { position: 'ASC' } },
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

  async updateTag(id: number, dto: UpdateTagDto) {
    const tag = await this.tags.findOneBy({ id });
    if (!tag) throw new NotFoundException();
    if (dto.name !== undefined && dto.name !== tag.name && (await this.tags.existsBy({ spaceId: tag.spaceId, name: dto.name }))) throw new BadRequestException('Tag already exists');
    await this.tags.update(id, dto);
    this.live.changed();
  }

  async removeTag(id: number) {
    const { affected } = await this.tags.delete(id);
    if (!affected) throw new NotFoundException();
    this.live.changed();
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

  private async fieldNameFree(spaceId: number, name: string, exceptId?: number) {
    const found = await this.fields.findOneBy({ spaceId, name });
    if (found && found.id !== exceptId) throw new BadRequestException('Field already exists');
  }

  /** id가 없는 선택지에 새 id를 주고, 이름 중복을 막는다. */
  private numberOptions(options: OptionDto[], previous: CustomField['options'] = []) {
    if (new Set(options.map((o) => o.name)).size !== options.length) throw new BadRequestException('Option names must be unique');
    if (options.some((o) => o.id !== undefined && !previous.some((p) => p.id === o.id))) throw new BadRequestException('Unknown option');
    let next = Math.max(0, ...previous.map((o) => o.id)) + 1;
    return options.map((o) => ({ id: o.id ?? next++, name: o.name, color: o.color }));
  }

  async createField(spaceId: number, dto: FieldDto) {
    if (!(await this.spaces.existsBy({ id: spaceId }))) throw new NotFoundException();
    if (dto.options?.length && dto.type !== 'dropdown') throw new BadRequestException('Only dropdowns have options');
    await this.fieldNameFree(spaceId, dto.name);
    const position = ((await this.fields.maximum('position', { spaceId })) ?? -1) + 1;
    const field = await this.fields.save({
      spaceId, name: dto.name, type: dto.type, position, options: this.numberOptions(dto.options ?? []),
    });
    this.live.changed();
    return field;
  }

  async updateField(id: number, { position, options, ...dto }: UpdateFieldDto) {
    const field = await this.fields.findOneBy({ id });
    if (!field) throw new NotFoundException();
    if (options && field.type !== 'dropdown') throw new BadRequestException('Only dropdowns have options');
    if (dto.name) await this.fieldNameFree(field.spaceId, dto.name, id);
    if (options) {
      const next = this.numberOptions(options, field.options);
      const removed = field.options.filter((o) => !next.some((n) => n.id === o.id)).map((o) => String(o.id));
      if (removed.length) await this.fieldValues.delete({ fieldId: id, value: In(removed) });
      field.options = next;
    }
    await this.fields.save({ ...field, ...dto });
    if (position !== undefined) {
      const others = (await this.fields.find({ where: { spaceId: field.spaceId }, order: { position: 'ASC' } })).filter((f) => f.id !== id);
      for (const [i, { id: fieldId }] of others.toSpliced(position, 0, field).entries()) await this.fields.update(fieldId, { position: i });
    }
    this.live.changed();
  }

  async removeField(id: number) {
    const { affected } = await this.fields.delete(id);
    if (!affected) throw new NotFoundException();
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

  @Patch('tags/:id') @HttpCode(204)
  updateTag(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateTagDto) { return this.service.updateTag(id, dto); }

  @Delete('tags/:id') @HttpCode(204)
  removeTag(@Param('id', ParseIntPipe) id: number) { return this.service.removeTag(id); }

  @Post('spaces/:id/statuses')
  createStatus(@Param('id', ParseIntPipe) id: number, @Body() dto: StatusDto) { return this.service.createStatus(id, dto); }

  @Patch('statuses/:id') @HttpCode(204)
  updateStatus(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateStatusDto) { return this.service.updateStatus(id, dto); }

  @Delete('statuses/:id') @HttpCode(204)
  removeStatus(@Param('id', ParseIntPipe) id: number, @Query('moveTo', ParseIntPipe) moveTo: number) {
    return this.service.removeStatus(id, moveTo);
  }

  @Post('spaces/:id/fields')
  createField(@Param('id', ParseIntPipe) id: number, @Body() dto: FieldDto) { return this.service.createField(id, dto); }

  @Patch('fields/:id') @HttpCode(204)
  updateField(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateFieldDto) { return this.service.updateField(id, dto); }

  @Delete('fields/:id') @HttpCode(204)
  removeField(@Param('id', ParseIntPipe) id: number) { return this.service.removeField(id); }

  @Patch('lists/:id') @HttpCode(204)
  renameList(@Param('id', ParseIntPipe) id: number, @Body() dto: NameDto) {
    return this.service.rename('lists', id, dto);
  }

  @Delete('lists/:id') @HttpCode(204)
  removeList(@Param('id', ParseIntPipe) id: number) { return this.service.removeList(id); }
}
