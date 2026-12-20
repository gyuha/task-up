import { ForbiddenException, Injectable, NotFoundException, type OnApplicationBootstrap } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { Attachment, ChecklistItem, Comment, CustomField, Setting, Space, SpaceMember, Status, Tag, Task, TaskList, User, type SpaceRole } from './entities.js';

const RANK: Record<SpaceRole, number> = { viewer: 1, editor: 2, admin: 3 };
/** 어떤 대상의 id로 그 대상이 속한 Space를 찾는다. */
export type Target = 'space' | 'list' | 'task' | 'status' | 'tag' | 'field' | 'comment' | 'checklist' | 'attachment';

/**
 * Space별 접근 권한. 워크스페이스 관리자는 모든 Space의 관리자다.
 * 접근 권한이 없는 Space는 존재 자체를 알리지 않으려고 404로 답하고, 권한이 모자라면 403이다.
 */
@Injectable()
export class AccessService implements OnApplicationBootstrap {
  constructor(
    @InjectRepository(SpaceMember) private members: Repository<SpaceMember>,
    @InjectRepository(Space) private spaces: Repository<Space>,
    @InjectRepository(User) private users: Repository<User>,
    @InjectRepository(Setting) private settings: Repository<Setting>,
    @InjectRepository(TaskList) private lists: Repository<TaskList>,
    @InjectRepository(Task) private tasks: Repository<Task>,
    @InjectRepository(Status) private statuses: Repository<Status>,
    @InjectRepository(Tag) private tags: Repository<Tag>,
    @InjectRepository(CustomField) private fields: Repository<CustomField>,
    @InjectRepository(Comment) private comments: Repository<Comment>,
    @InjectRepository(ChecklistItem) private checklist: Repository<ChecklistItem>,
    @InjectRepository(Attachment) private attachments: Repository<Attachment>,
  ) {}

  /** 멤버 제도가 생기기 전의 Space는 한 번만, 지금 쓰는 모든 사용자를 멤버로 둔다(관리자는 관리자, 나머지는 편집자). */
  async onApplicationBootstrap() {
    if ((await this.settings.findOneBy({ key: 'spaceMembersMigrated' }))?.value === 'true') return;
    const users = await this.users.findBy({ status: 'active' });
    for (const { id: spaceId } of await this.spaces.find({ select: { id: true } })) {
      if (await this.members.existsBy({ spaceId })) continue;
      await this.members.insert(users.map((u) => ({ spaceId, userId: u.id, role: u.role === 'admin' ? 'admin' : 'editor' }) as const));
    }
    await this.settings.save({ key: 'spaceMembersMigrated', value: 'true' });
  }

  async roleIn(user: User, spaceId: number): Promise<SpaceRole | null> {
    if (user.role === 'admin') return 'admin';
    return (await this.members.findOneBy({ spaceId, userId: user.id }))?.role ?? null;
  }

  /** 이 사용자가 볼 수 있는 Space id와 역할. 워크스페이스 관리자는 모든 Space다. */
  async visible(user: User): Promise<Map<number, SpaceRole>> {
    if (user.role === 'admin') return new Map((await this.spaces.find({ select: { id: true } })).map((s) => [s.id, 'admin' as const]));
    return new Map((await this.members.findBy({ userId: user.id })).map((m) => [m.spaceId, m.role]));
  }

  async check(user: User, spaceId: number, min: SpaceRole) {
    const role = await this.roleIn(user, spaceId);
    if (!role) throw new NotFoundException();
    if (RANK[role] < RANK[min]) throw new ForbiddenException(min === 'admin' ? 'Only the Space admin can do this' : 'You have read-only access to this Space');
  }

  async spaceOf(target: Target, id: number): Promise<number> {
    const found = async <T extends { id: number }>(repo: Repository<T>, pick: (row: T) => number | Promise<number>) => {
      const row = await repo.findOneBy({ id } as never);
      if (!row) throw new NotFoundException();
      return pick(row);
    };
    const ofList = (listId: number) => this.lists.findOneByOrFail({ id: listId }).then((l) => l.spaceId);
    const ofTask = (taskId: number) => this.tasks.findOneByOrFail({ id: taskId }).then((t) => ofList(t.listId));
    switch (target) {
      case 'space': return found(this.spaces, (s) => s.id);
      case 'list': return found(this.lists, (l) => l.spaceId);
      case 'status': return found(this.statuses, (s) => s.spaceId);
      case 'tag': return found(this.tags, (t) => t.spaceId);
      case 'field': return found(this.fields, (f) => f.spaceId);
      case 'task': return found(this.tasks, (t) => ofList(t.listId));
      case 'comment': return found(this.comments, (c) => ofTask(c.taskId));
      case 'checklist': return found(this.checklist, (c) => ofTask(c.taskId));
      case 'attachment': return found(this.attachments, (a) => ofTask(a.taskId));
    }
  }

  /** 대상이 속한 Space에서 최소 min 권한이 있는지 확인한다. */
  async guard(user: User, target: Target, id: number, min: SpaceRole) {
    await this.check(user, target === 'space' ? id : await this.spaceOf(target, id), min);
  }

  /** 접근 권한이 있는 Space들의 리스트 id */
  async listIds(user: User) {
    const spaceIds = [...(await this.visible(user)).keys()];
    return (await this.lists.find({ where: { spaceId: In(spaceIds) }, select: { id: true } })).map((l) => l.id);
  }

  async membersOf(spaceId: number) {
    return (await this.members.find({ where: { spaceId }, order: { id: 'ASC' } })).map(({ userId, role }) => ({ userId, role }));
  }

  async setMember(spaceId: number, userId: number, role: SpaceRole) {
    const user = await this.users.findOneBy({ id: userId });
    if (!user || user.status !== 'active') throw new NotFoundException('Unknown user');
    const current = await this.members.findOneBy({ spaceId, userId });
    if (current?.role === 'admin' && role !== 'admin') await this.assertNotLastAdmin(spaceId);
    if (current) await this.members.update(current.id, { role });
    else await this.members.insert({ spaceId, userId, role });
  }

  async removeMember(spaceId: number, userId: number) {
    const current = await this.members.findOneBy({ spaceId, userId });
    if (!current) throw new NotFoundException();
    if (current.role === 'admin') await this.assertNotLastAdmin(spaceId);
    await this.members.delete(current.id);
  }

  private async assertNotLastAdmin(spaceId: number) {
    if ((await this.members.countBy({ spaceId, role: 'admin' })) <= 1) throw new ForbiddenException('A Space needs at least one admin');
  }

  async addCreator(spaceId: number, userId: number) {
    await this.members.insert({ spaceId, userId, role: 'admin' });
  }
}
