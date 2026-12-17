import {
  BadRequestException, Body, ConflictException, Controller, Delete, Get, HttpCode, Injectable, NotFoundException, Param, ParseIntPipe, Patch,
  Post, Put, Query, Res, UploadedFile, UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { InjectRepository } from '@nestjs/typeorm';
import { IsArray, IsBoolean, IsIn, IsInt, IsNotEmpty, IsObject, IsOptional, IsString, MaxLength } from 'class-validator';
import type { Response } from 'express';
import { randomUUID } from 'node:crypto';
import { diskStorage } from 'multer';
import { In, IsNull, Not, Repository } from 'typeorm';
import { CurrentUser } from './auth.js';
import { uploadDir } from './config.js';
import { DocAsset, DocComment, DocFavorite, DocPage, DocTemplate, DocVersion, User } from './entities.js';
import { matchesText } from './hangul.js';
import { Live } from './live.js';
import { trim } from './util.js';

const TRASH_DAYS = 30;
const SNAPSHOT_GAP_MS = 10 * 60 * 1000;
const MAX_DB = 400_000;
const MAX_CONTENT = 5_000_000;
const INLINE = ['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'video/mp4', 'video/webm'];

type Json = { type?: string; text?: string; attrs?: Record<string, unknown>; content?: Json[] };
const BLOCKS = new Set(['paragraph', 'heading', 'listItem', 'taskItem', 'blockquote', 'codeBlock', 'banner', 'column', 'detailsSummary', 'details']);

/** TipTap 문서에서 검색용 글을 뽑는다. 문서가 아니면 받은 글 그대로 쓴다. */
export function plainOf(content: string): string {
  if (!content.startsWith('{')) return content;
  let doc: Json;
  try { doc = JSON.parse(content) as Json; } catch { return content; }
  const out: string[] = [];
  const walk = (n: Json) => {
    if (n.type === 'text') { out.push(n.text ?? ''); return; }
    if (n.type === 'mention' || n.type === 'button') { out.push(String(n.attrs?.label ?? '')); return; }
    for (const c of n.content ?? []) walk(c);
    if (n.type && BLOCKS.has(n.type)) out.push('\n');
  };
  walk(doc);
  return out.join('').replace(/\n{2,}/g, '\n').trim();
}

const PROP_TYPES = ['text', 'number', 'select', 'multi_select', 'status', 'date', 'checkbox', 'url', 'email', 'phone', 'person', 'created_time', 'edited_time', 'formula', 'relation', 'rollup', 'button', 'files'];
const VIEW_TYPES = ['table', 'board', 'list', 'gallery', 'calendar', 'timeline', 'chart', 'form', 'feed'];
type DbDef = { props: { id: string; name: string; type: string; options?: { id: string; name: string; color: string }[] }[]; views: { id: string; name: string; type: string }[] };

const uid = () => randomUUID().slice(0, 8);
const defaultDb = (): DbDef => ({
  props: [
    { id: 'status', name: 'Status', type: 'status', options: [{ id: 's1', name: 'Not started', color: 'gray' }, { id: 's2', name: 'In progress', color: 'blue' }, { id: 's3', name: 'Done', color: 'green' }] },
    { id: 'date', name: 'Date', type: 'date' },
  ],
  views: [{ id: uid(), name: 'Table', type: 'table' }],
});

function checkDb(value: unknown): DbDef {
  const db = value as DbDef;
  if (JSON.stringify(value ?? null).length > MAX_DB || !db || !Array.isArray(db.props) || !Array.isArray(db.views) || db.views.length === 0) throw new BadRequestException('Invalid database definition');
  const ids = new Set<string>();
  for (const p of db.props) {
    if (!p || typeof p.id !== 'string' || !p.id || ids.has(p.id) || typeof p.name !== 'string' || !PROP_TYPES.includes(p.type)) throw new BadRequestException('Invalid property');
    ids.add(p.id);
  }
  for (const v of db.views) if (!v || typeof v.id !== 'string' || typeof v.name !== 'string' || !VIEW_TYPES.includes(v.type)) throw new BadRequestException('Invalid view');
  return db;
}

class CreatePageDto {
  @IsOptional() @IsInt() parentId?: number | null;
  @IsOptional() @IsString() @MaxLength(300) title?: string;
  @IsOptional() @IsString() @MaxLength(200) icon?: string;
  @IsOptional() @IsIn(['page', 'database']) kind?: 'page' | 'database';
  @IsOptional() @IsString() @MaxLength(MAX_CONTENT) content?: string;
  @IsOptional() @IsObject() props?: Record<string, unknown>;
  @IsOptional() @IsObject() db?: object;
}

class UpdatePageDto {
  @IsOptional() @IsString() @MaxLength(300) title?: string;
  @IsOptional() @IsString() @MaxLength(200) icon?: string;
  @IsOptional() @IsString() @MaxLength(300) cover?: string;
  @IsOptional() @IsIn(['sans', 'serif', 'mono']) font?: string;
  @IsOptional() @IsBoolean() fullWidth?: boolean;
  @IsOptional() @IsString() @MaxLength(MAX_CONTENT) content?: string;
  /** content를 읽었을 때의 버전. 그사이 바뀌었으면 409. */
  @IsOptional() @IsInt() rev?: number;
  @IsOptional() @IsObject() db?: object;
  @IsOptional() @IsObject() props?: Record<string, unknown>;
}

class MoveDto {
  @IsOptional() @IsInt() parentId?: number | null;
  @IsOptional() @IsInt() afterId?: number | null;
}

class CommentDto {
  @IsString() @IsNotEmpty() @MaxLength(100_000) body: string;
  @IsOptional() @IsInt() parentId?: number;
}

class CommentUpdateDto {
  @IsOptional() @IsString() @IsNotEmpty() @MaxLength(100_000) body?: string;
  @IsOptional() @IsBoolean() resolved?: boolean;
}

class BulkRowsDto {
  @IsArray() rows: { id?: number; title?: string; props?: Record<string, unknown> }[];
}

class TemplateDto {
  @trim @IsString() @IsNotEmpty() @MaxLength(100) name: string;
  @IsInt() pageId: number;
}

const upload = FileInterceptor('file', {
  storage: diskStorage({ destination: uploadDir, filename: (_req, _file, cb) => cb(null, randomUUID()) }),
  limits: { fileSize: 20 * 1024 * 1024 },
});

const summary = (p: DocPage) => ({
  id: p.id, code: p.code, parentId: p.parentId, position: p.position, title: p.title, icon: p.icon, kind: p.kind, inDb: p.inDb,
});

@Injectable()
export class DocsService {
  constructor(
    @InjectRepository(DocPage) private pages: Repository<DocPage>,
    @InjectRepository(DocFavorite) private favorites: Repository<DocFavorite>,
    @InjectRepository(DocComment) private comments: Repository<DocComment>,
    @InjectRepository(DocVersion) private versions: Repository<DocVersion>,
    @InjectRepository(DocTemplate) private templates: Repository<DocTemplate>,
    @InjectRepository(DocAsset) private assets: Repository<DocAsset>,
    private live: Live,
  ) {}

  /** 숫자 id 또는 5자리 코드로 찾는다. */
  async find(idOrCode: string, trashed = false) {
    const where = /^\d+$/.test(idOrCode) ? { id: Number(idOrCode) } : { code: idOrCode };
    const page = await this.pages.findOneBy({ ...where, trashedAt: trashed ? Not(IsNull()) : IsNull() });
    if (!page) throw new NotFoundException();
    return page;
  }

  private async mustFind(id: number) {
    const page = await this.pages.findOneBy({ id, trashedAt: IsNull() });
    if (!page) throw new NotFoundException();
    return page;
  }

  async tree() {
    const pages = await this.pages.find({ where: { trashedAt: IsNull(), inDb: false }, order: { position: 'ASC', id: 'ASC' } });
    return pages.map(summary);
  }

  async get(idOrCode: string) {
    const page = await this.find(idOrCode);
    return this.full(page);
  }

  private full(p: DocPage) {
    return {
      ...summary(p), cover: p.cover, font: p.font, fullWidth: p.fullWidth, content: p.content, rev: p.rev,
      db: p.db ? (JSON.parse(p.db) as DbDef) : null, props: JSON.parse(p.props) as Record<string, unknown>,
      createdAt: p.createdAt, updatedAt: p.updatedAt, createdById: p.createdById, updatedById: p.updatedById,
    };
  }

  async rows(dbId: number) {
    await this.mustFind(dbId);
    const rows = await this.pages.find({ where: { parentId: dbId, trashedAt: IsNull() }, order: { position: 'ASC', id: 'ASC' } });
    return rows.map((r) => ({ ...summary(r), cover: r.cover, props: JSON.parse(r.props) as Record<string, unknown>, hasContent: r.plain.length > 0, preview: r.plain.slice(0, 240), createdAt: r.createdAt, updatedAt: r.updatedAt, createdById: r.createdById, updatedById: r.updatedById }));
  }

  /** 행을 한꺼번에 만들고(id 없음) 고친다(id 있음). CSV 가져오기가 쓴다. */
  async bulkRows(dbId: number, dto: BulkRowsDto, user: User) {
    const db = await this.mustFind(dbId);
    if (db.kind !== 'database') throw new BadRequestException('Not a database');
    if (dto.rows.length > 2000) throw new BadRequestException('Too many rows');
    let created = 0, updated = 0;
    let position = await this.lastPosition(dbId);
    await this.pages.manager.transaction(async (tx) => {
      for (const r of dto.rows) {
        const props = r.props && typeof r.props === 'object' ? r.props : {};
        if (JSON.stringify(props).length > 50_000) throw new BadRequestException('Too much data');
        if (r.id) {
          const row = await tx.findOneBy(DocPage, { id: r.id, parentId: dbId, trashedAt: IsNull() });
          if (!row) continue;
          const next = { ...(JSON.parse(row.props) as Record<string, unknown>) };
          for (const [k, v] of Object.entries(props)) { if (v === null) delete next[k]; else next[k] = v; }
          await tx.update(DocPage, row.id, { props: JSON.stringify(next), ...(r.title !== undefined ? { title: String(r.title).slice(0, 300) } : {}), updatedById: user.id, updatedAt: new Date() });
          updated++;
        } else {
          const clean = Object.fromEntries(Object.entries(props).filter(([, v]) => v !== null));
          await tx.save(tx.create(DocPage, { parentId: dbId, position: position++, title: String(r.title ?? '').slice(0, 300), kind: 'page', inDb: true, content: '', plain: '', props: JSON.stringify(clean), createdById: user.id, updatedById: user.id, updatedAt: new Date() }));
          created++;
        }
      }
    });
    this.live.changed();
    return { created, updated };
  }

  private async lastPosition(parentId: number | null) {
    const last = await this.pages.findOne({ where: { parentId: parentId ?? IsNull(), trashedAt: IsNull() }, order: { position: 'DESC' } });
    return (last?.position ?? 0) + 1;
  }

  async create(dto: CreatePageDto, user: User) {
    let parent: DocPage | null = null;
    if (dto.parentId) parent = await this.mustFind(dto.parentId);
    const kind = dto.kind ?? 'page';
    if (parent?.kind === 'database' && kind === 'database') throw new BadRequestException('A database row cannot be a database');
    const inDb = parent?.kind === 'database';
    const content = dto.content ?? '';
    const created = await this.pages.save(this.pages.create({
      parentId: parent?.id ?? null, position: await this.lastPosition(parent?.id ?? null), title: dto.title ?? '', icon: dto.icon ?? '',
      kind, inDb, content, plain: plainOf(content), props: JSON.stringify(inDb ? (dto.props ?? {}) : {}),
      db: kind === 'database' ? JSON.stringify(dto.db ? checkDb(dto.db) : defaultDb()) : null,
      createdById: user.id, updatedById: user.id, updatedAt: new Date(),
    }));
    this.live.changed();
    return this.full(created);
  }

  async update(id: number, dto: UpdatePageDto, user: User) {
    const page = await this.mustFind(id);
    const patch: Partial<DocPage> = {};
    for (const key of ['title', 'icon', 'cover', 'font', 'fullWidth'] as const) if (dto[key] !== undefined) (patch as Record<string, unknown>)[key] = dto[key];
    if (dto.content !== undefined) {
      if (dto.rev !== undefined && dto.rev !== page.rev) throw new ConflictException({ message: 'The page changed while you were editing', conflict: { ...this.full(page) } });
      // 고치기 직전 상태를 일정 간격마다 버전으로 남긴다.
      if (page.content && page.content !== dto.content) await this.snapshot(page, user.id, false);
      patch.content = dto.content;
      patch.plain = plainOf(dto.content);
      patch.rev = page.rev + 1;
    }
    if (dto.db !== undefined) {
      if (page.kind !== 'database') throw new BadRequestException('Not a database');
      patch.db = JSON.stringify(checkDb(dto.db));
    }
    if (dto.props !== undefined) {
      const next = { ...(JSON.parse(page.props) as Record<string, unknown>) };
      for (const [k, v] of Object.entries(dto.props)) { if (v === null) delete next[k]; else next[k] = v; }
      const text = JSON.stringify(next);
      if (text.length > 50_000) throw new BadRequestException('Too much data');
      patch.props = text;
    }
    if (Object.keys(patch).length) await this.pages.update(id, { ...patch, updatedById: user.id, updatedAt: new Date() });
    this.live.changed();
    return this.full(await this.mustFind(id));
  }

  /** afterId 뒤(없으면 맨 앞)로 옮긴다. 자기 자신이나 자손 아래로는 옮길 수 없다. */
  async move(id: number, dto: MoveDto) {
    const page = await this.mustFind(id);
    // 데이터베이스 행은 같은 데이터베이스 안에서 순서만 바꿀 수 있다.
    if (page.inDb && (dto.parentId ?? null) !== page.parentId) throw new BadRequestException('Database rows cannot be moved');
    const parentId = dto.parentId ?? null;
    if (parentId !== null) {
      const parent = await this.mustFind(parentId);
      if (parent.kind === 'database' && !page.inDb) throw new BadRequestException('Cannot move a page into a database');
      for (let at: DocPage | null = parent; at; at = at.parentId ? await this.pages.findOneBy({ id: at.parentId }) : null) {
        if (at.id === id) throw new BadRequestException('Cannot move a page into itself');
      }
    }
    const siblings = (await this.pages.find({ where: { parentId: parentId ?? IsNull(), trashedAt: IsNull() }, order: { position: 'ASC', id: 'ASC' } })).filter((s) => s.id !== id);
    const at = dto.afterId ? siblings.findIndex((s) => s.id === dto.afterId) + 1 : 0;
    siblings.splice(at, 0, page);
    // 형제 순서를 1부터 다시 매겨 소수점이 쌓이지 않게 한다.
    await this.pages.manager.transaction(async (tx) => {
      for (const [i, s] of siblings.entries()) await tx.update(DocPage, s.id, s.id === id ? { parentId, position: i + 1 } : { position: i + 1 });
    });
    this.live.changed();
  }

  private async descendants(id: number) {
    const all = [id];
    for (let frontier = [id]; frontier.length;) {
      frontier = (await this.pages.find({ where: { parentId: In(frontier) }, select: { id: true } })).map((p) => p.id);
      all.push(...frontier);
    }
    return all;
  }

  async duplicate(id: number, user: User) {
    const root = await this.mustFind(id);
    const copy = async (page: DocPage, parentId: number | null, position: number, title: string): Promise<DocPage> => {
      const { id: _id, code: _code, createdAt: _c, ...rest } = page;
      const created = await this.pages.save(this.pages.create({ ...rest, code: null, parentId, position, title, rev: 1, createdById: user.id, updatedById: user.id, updatedAt: new Date() }));
      const children = await this.pages.find({ where: { parentId: page.id, trashedAt: IsNull() }, order: { position: 'ASC', id: 'ASC' } });
      for (const [i, child] of children.entries()) await copy(child, created.id, child.position || i + 1, child.title);
      return created;
    };
    const created = await copy(root, root.parentId, root.position + 0.5, root.title ? `${root.title} (copy)` : '');
    await this.move(created.id, { parentId: root.parentId, afterId: root.id });
    this.live.changed();
    return this.full(await this.mustFind(created.id));
  }

  async trash(id: number) {
    await this.mustFind(id);
    const ids = await this.descendants(id);
    await this.pages.update({ id: In(ids), trashedAt: IsNull() }, { trashedAt: new Date(), trashedWith: id });
    this.live.changed();
  }

  async listTrash() {
    const limit = new Date(Date.now() - TRASH_DAYS * 86_400_000);
    for (const old of await this.pages.find({ where: { trashedAt: Not(IsNull()) } })) {
      if (old.trashedWith === old.id && old.trashedAt! < limit) await this.purge(old.id, true);
    }
    const roots = await this.pages.find({ where: { trashedAt: Not(IsNull()) }, order: { trashedAt: 'DESC' } });
    return roots.filter((p) => p.trashedWith === p.id).map((p) => ({ id: p.id, title: p.title, icon: p.icon, kind: p.kind, trashedAt: p.trashedAt }));
  }

  async restore(id: number) {
    const root = await this.pages.findOneBy({ id, trashedAt: Not(IsNull()) });
    if (!root || root.trashedWith !== id) throw new NotFoundException();
    const parent = root.parentId ? await this.pages.findOneBy({ id: root.parentId }) : null;
    // 부모가 여전히 휴지통에 있으면 맨 위로 꺼낸다.
    const lost = !!parent && parent.trashedAt !== null;
    await this.pages.update({ trashedWith: id }, { trashedAt: null, trashedWith: null });
    if (lost) await this.pages.update(id, { parentId: null, inDb: false, position: await this.lastPosition(null) });
    this.live.changed();
  }

  async purge(id: number, silent = false) {
    const root = await this.pages.findOneBy({ id, trashedAt: Not(IsNull()) });
    if (!root || root.trashedWith !== id) throw new NotFoundException();
    const ids = (await this.pages.find({ where: { trashedWith: id }, select: { id: true } })).map((p) => p.id);
    await this.comments.delete({ pageId: In(ids) });
    await this.versions.delete({ pageId: In(ids) });
    await this.favorites.delete({ pageId: In(ids) });
    await this.assets.delete({ pageId: In(ids) });
    await this.pages.delete(ids);
    if (!silent) this.live.changed();
  }

  async favoriteIds(user: User) {
    return (await this.favorites.find({ where: { userId: user.id } })).map((f) => f.pageId);
  }

  async setFavorite(id: number, on: boolean, user: User) {
    await this.mustFind(id);
    if (on) await this.favorites.save({ userId: user.id, pageId: id });
    else await this.favorites.delete({ userId: user.id, pageId: id });
    this.live.changed();
  }

  // ---- 댓글 ----
  async listComments(pageId: number) {
    await this.mustFind(pageId);
    return this.comments.find({ where: { pageId }, order: { id: 'ASC' } });
  }

  async addComment(pageId: number, dto: CommentDto, user: User) {
    await this.mustFind(pageId);
    if (dto.parentId) {
      const parent = await this.comments.findOneBy({ id: dto.parentId, pageId });
      if (!parent || parent.parentId) throw new BadRequestException('Invalid reply target');
    }
    const saved = await this.comments.save(this.comments.create({ pageId, parentId: dto.parentId ?? null, userId: user.id, body: dto.body }));
    this.live.changed();
    return saved;
  }

  async updateComment(id: number, dto: CommentUpdateDto, user: User) {
    const comment = await this.comments.findOneBy({ id });
    if (!comment) throw new NotFoundException();
    if (dto.body !== undefined) {
      if (comment.userId !== user.id) throw new BadRequestException('You can only edit your own comments');
      comment.body = dto.body;
      comment.editedAt = new Date();
    }
    if (dto.resolved !== undefined) comment.resolved = dto.resolved;
    await this.comments.save(comment);
    this.live.changed();
  }

  async removeComment(id: number, user: User) {
    const comment = await this.comments.findOneBy({ id });
    if (!comment) throw new NotFoundException();
    if (comment.userId !== user.id && user.role !== 'admin') throw new BadRequestException('You can only delete your own comments');
    await this.comments.delete({ id: In([id, ...(await this.comments.find({ where: { parentId: id } })).map((c) => c.id)]) });
    this.live.changed();
  }

  // ---- 버전 기록 ----
  private async snapshot(page: DocPage, userId: number, force: boolean) {
    const last = await this.versions.findOne({ where: { pageId: page.id }, order: { id: 'DESC' } });
    if (!force && last && Date.now() - last.createdAt.getTime() < SNAPSHOT_GAP_MS) return;
    if (last && last.content === page.content && last.title === page.title) return;
    await this.versions.save(this.versions.create({ pageId: page.id, title: page.title, content: page.content, createdById: userId }));
  }

  async listVersions(pageId: number) {
    await this.mustFind(pageId);
    return (await this.versions.find({ where: { pageId }, order: { id: 'DESC' }, take: 100 })).map((v) => ({ id: v.id, title: v.title, createdAt: v.createdAt, createdById: v.createdById }));
  }

  async getVersion(pageId: number, id: number) {
    const version = await this.versions.findOneBy({ id, pageId });
    if (!version) throw new NotFoundException();
    return version;
  }

  async saveVersion(pageId: number, user: User) {
    const page = await this.mustFind(pageId);
    await this.snapshot(page, user.id, true);
  }

  async restoreVersion(pageId: number, id: number, user: User) {
    const page = await this.mustFind(pageId);
    const version = await this.getVersion(pageId, id);
    await this.snapshot(page, user.id, true);
    await this.pages.update(pageId, { content: version.content, plain: plainOf(version.content), title: version.title, rev: page.rev + 1, updatedById: user.id, updatedAt: new Date() });
    this.live.changed();
  }

  // ---- 템플릿 ----
  listTemplates() { return this.templates.find({ order: { id: 'ASC' } }); }

  async addTemplate(dto: TemplateDto, user: User) {
    const page = await this.mustFind(dto.pageId);
    const saved = await this.templates.save(this.templates.create({ name: dto.name, icon: page.icon, content: page.content, createdById: user.id }));
    this.live.changed();
    return saved;
  }

  async removeTemplate(id: number) {
    const { affected } = await this.templates.delete(id);
    if (!affected) throw new NotFoundException();
    this.live.changed();
  }

  // ---- 검색 ----
  async search(q: string) {
    const text = q.trim();
    if (!text) return [];
    const pages = await this.pages.find({ where: { trashedAt: IsNull() } });
    const byId = new Map(pages.map((p) => [p.id, p]));
    const hits: { page: DocPage; where: 'title' | 'text' | 'property'; snippet: string }[] = [];
    for (const p of pages) {
      if (matchesText(p.title, text)) { hits.push({ page: p, where: 'title', snippet: '' }); continue; }
      const index = p.plain.toLowerCase().indexOf(text.toLowerCase());
      if (index >= 0 || matchesText(p.plain, text)) {
        const at = Math.max(0, index);
        hits.push({ page: p, where: 'text', snippet: p.plain.slice(Math.max(0, at - 30), at + 80).replace(/\n/g, ' ') });
        continue;
      }
      if (p.inDb) {
        const values = Object.values(JSON.parse(p.props) as Record<string, unknown>).filter((v) => typeof v === 'string' || typeof v === 'number').join(' ');
        if (values && matchesText(values, text)) hits.push({ page: p, where: 'property', snippet: values.slice(0, 80) });
      }
    }
    return hits.slice(0, 40).map(({ page, where, snippet }) => ({
      ...summary(page), where, snippet, parentTitle: page.parentId ? byId.get(page.parentId)?.title ?? '' : '',
    }));
  }

  // ---- 파일 ----
  async addAsset(pageId: number, file: Express.Multer.File) {
    await this.mustFind(pageId);
    const name = Buffer.from(file.originalname, 'latin1').toString('utf8');
    const saved = await this.assets.save(this.assets.create({ pageId, name, mime: file.mimetype, size: file.size, file: file.filename }));
    return { id: saved.id, name, mime: saved.mime, size: saved.size, url: `/api/docs/files/${saved.id}` };
  }

  async asset(id: number) {
    const asset = await this.assets.findOneBy({ id });
    if (!asset) throw new NotFoundException();
    return asset;
  }
}

@Controller('docs')
export class DocsController {
  constructor(private service: DocsService) {}

  @Get('pages') tree() { return this.service.tree(); }
  @Get('favorites') favorites(@CurrentUser() user: User) { return this.service.favoriteIds(user); }
  @Get('trash') trash() { return this.service.listTrash(); }
  @Get('templates') templates() { return this.service.listTemplates(); }
  @Get('search') search(@Query('q') q = '') { return this.service.search(q); }

  @Post('pages') create(@Body() dto: CreatePageDto, @CurrentUser() user: User) { return this.service.create(dto, user); }
  @Get('pages/:id') get(@Param('id') id: string) { return this.service.get(id); }
  @Get('pages/:id/rows') rows(@Param('id', ParseIntPipe) id: number) { return this.service.rows(id); }

  @Post('pages/:id/rows/bulk')
  bulk(@Param('id', ParseIntPipe) id: number, @Body() dto: BulkRowsDto, @CurrentUser() user: User) { return this.service.bulkRows(id, dto, user); }

  @Patch('pages/:id')
  update(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdatePageDto, @CurrentUser() user: User) { return this.service.update(id, dto, user); }

  @Patch('pages/:id/move') @HttpCode(204)
  move(@Param('id', ParseIntPipe) id: number, @Body() dto: MoveDto) { return this.service.move(id, dto); }

  @Post('pages/:id/duplicate')
  duplicate(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: User) { return this.service.duplicate(id, user); }

  @Delete('pages/:id') @HttpCode(204)
  remove(@Param('id', ParseIntPipe) id: number) { return this.service.trash(id); }

  @Post('trash/:id/restore') @HttpCode(204)
  restore(@Param('id', ParseIntPipe) id: number) { return this.service.restore(id); }

  @Delete('trash/:id') @HttpCode(204)
  purge(@Param('id', ParseIntPipe) id: number) { return this.service.purge(id); }

  @Put('pages/:id/favorite') @HttpCode(204)
  favorite(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: User) { return this.service.setFavorite(id, true, user); }

  @Delete('pages/:id/favorite') @HttpCode(204)
  unfavorite(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: User) { return this.service.setFavorite(id, false, user); }

  @Get('pages/:id/comments') comments(@Param('id', ParseIntPipe) id: number) { return this.service.listComments(id); }

  @Post('pages/:id/comments')
  addComment(@Param('id', ParseIntPipe) id: number, @Body() dto: CommentDto, @CurrentUser() user: User) { return this.service.addComment(id, dto, user); }

  @Patch('comments/:id') @HttpCode(204)
  updateComment(@Param('id', ParseIntPipe) id: number, @Body() dto: CommentUpdateDto, @CurrentUser() user: User) { return this.service.updateComment(id, dto, user); }

  @Delete('comments/:id') @HttpCode(204)
  removeComment(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: User) { return this.service.removeComment(id, user); }

  @Get('pages/:id/versions') versions(@Param('id', ParseIntPipe) id: number) { return this.service.listVersions(id); }

  @Post('pages/:id/versions') @HttpCode(204)
  saveVersion(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: User) { return this.service.saveVersion(id, user); }

  @Get('pages/:id/versions/:version')
  version(@Param('id', ParseIntPipe) id: number, @Param('version', ParseIntPipe) version: number) { return this.service.getVersion(id, version); }

  @Post('pages/:id/versions/:version/restore') @HttpCode(204)
  restoreVersion(@Param('id', ParseIntPipe) id: number, @Param('version', ParseIntPipe) version: number, @CurrentUser() user: User) {
    return this.service.restoreVersion(id, version, user);
  }

  @Post('templates')
  addTemplate(@Body() dto: TemplateDto, @CurrentUser() user: User) { return this.service.addTemplate(dto, user); }

  @Delete('templates/:id') @HttpCode(204)
  removeTemplate(@Param('id', ParseIntPipe) id: number) { return this.service.removeTemplate(id); }

  @Post('pages/:id/files') @UseInterceptors(upload)
  async addFile(@Param('id', ParseIntPipe) id: number, @UploadedFile() file?: Express.Multer.File) {
    if (!file) throw new BadRequestException('No file');
    return this.service.addAsset(id, file);
  }

  @Get('files/:id')
  async file(@Param('id', ParseIntPipe) id: number, @Res() res: Response) {
    const asset = await this.service.asset(id);
    const inline = INLINE.includes(asset.mime);
    res.set({
      'Content-Type': inline ? asset.mime : 'application/octet-stream', 'X-Content-Type-Options': 'nosniff',
      'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(asset.name)}`,
    });
    res.sendFile(asset.file, { root: uploadDir });
  }
}
