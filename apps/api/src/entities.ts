import {
  Column, CreateDateColumn, Entity, EntitySubscriberInterface, EventSubscriber, Index, type InsertEvent, JoinTable, ManyToMany, ManyToOne, OneToMany,
  PrimaryColumn, PrimaryGeneratedColumn, Unique, UpdateDateColumn, type Relation,
} from 'typeorm';

export type UserRole = 'admin' | 'member';
export type UserStatus = 'pending' | 'active' | 'disabled' | 'deleted';
export type SpaceRole = 'admin' | 'editor' | 'viewer';
export type StatusType = 'open' | 'active' | 'done' | 'closed';
export const FIELD_TYPES = ['text', 'number', 'dropdown', 'checkbox', 'date', 'url'] as const;
export type FieldType = (typeof FIELD_TYPES)[number];
export type FieldOption = { id: number; name: string; color: string };

const CODE_CHARS = 'abcdefghijklmnopqrstuvwxyz0123456789';
/** 주소에 쓰는 6자리 영문자·숫자 코드(예전에 만든 5자리 코드도 그대로 쓴다). 숫자 id와 섞이지 않게 영문자를 하나 이상 넣는다. */
export function newCode() {
  for (;;) {
    const code = Array.from({ length: 6 }, () => CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]).join('');
    if (/[a-z]/.test(code)) return code;
  }
}

@Entity()
export class User {
  @PrimaryGeneratedColumn() id: number;
  @Column({ unique: true }) email: string;
  @Column() name: string;
  @Column() color: string;
  @Column({ select: false }) passwordHash: string;
  /** 관리자는 설정과 사용자 승인을 맡는다. */
  @Column('varchar', { default: 'member' }) role: UserRole;
  /** pending: 가입 신청만 한 상태(로그인 불가), disabled: 관리자가 막은 상태. */
  @Column('varchar', { default: 'active' }) status: UserStatus;
  @CreateDateColumn() createdAt: Date;
  @Column('datetime', { nullable: true }) lastActiveAt: Date | null;
}

/** 워크스페이스 설정(이름, 가입 승인 여부 등)을 키-값으로 저장한다. */
@Entity()
export class Setting {
  @PrimaryColumn() key: string;
  @Column() value: string;
}

/** 워크스페이스의 Offidia 문서 전체(JSON)를 저장한다. */
@Entity()
export class OffidiaDoc {
  @PrimaryColumn() id: number;
  @Column('text') content: string;
  /** 공동 편집 상태(Yjs). 다시 접속한 화면의 변경을 합치는 데 쓴다. 없으면 content로 만든다. */
  @Column('blob', { nullable: true }) state: Buffer | null;
  @Column({ default: 1 }) rev: number;
  @Column('int', { nullable: true }) updatedById: number | null;
  @Column('datetime', { default: () => 'CURRENT_TIMESTAMP' }) updatedAt: Date;
}

@Entity()
export class Session {
  @PrimaryColumn() tokenHash: string;
  @Column() userId: number;
  @ManyToOne(() => User, { onDelete: 'CASCADE' }) user: Relation<User>;
  @Column('integer') expiresAt: number;
}

/** MCP 호스트 등 외부 클라이언트 인증용 API 키. 원문은 발급 시 한 번만 보여 주고 해시만 저장한다. */
@Entity()
export class ApiKey {
  @PrimaryGeneratedColumn() id: number;
  @Column() userId: number;
  @ManyToOne(() => User, { onDelete: 'CASCADE' }) user: Relation<User>;
  @Column() name: string;
  @Column() prefix: string;
  @Column({ unique: true, select: false }) keyHash: string;
  @CreateDateColumn() createdAt: Date;
  @Column('datetime', { nullable: true }) lastUsedAt: Date | null;
}

@Entity()
export class Space {
  @PrimaryGeneratedColumn() id: number;
  @Column() name: string;
  @Column() color: string;
  /** lucide 아이콘 이름. 빈 문자열이면 이름의 첫 글자를 보여 준다. */
  @Column({ default: '' }) icon: string;
  /** 태스크 ID의 접두어(대문자, 예: POT). 정하면 바꿀 수 없다. 접두어가 생기기 전의 Space는 null이다. */
  @Column('varchar', { length: 6, nullable: true, unique: true }) prefix: string | null;
  /** 이 Space에서 마지막으로 매긴 태스크 번호. 지워도 줄지 않아 번호가 겹치지 않는다. */
  @Column('integer', { default: 0 }) taskSeq: number;
  @OneToMany(() => SpaceMember, (m) => m.space) members: Relation<SpaceMember[]>;
  @OneToMany(() => Status, (s) => s.space) statuses: Relation<Status[]>;
  @OneToMany(() => TaskList, (l) => l.space) lists: Relation<TaskList[]>;
  @OneToMany(() => Tag, (t) => t.space) tags: Relation<Tag[]>;
  @OneToMany(() => CustomField, (f) => f.space) fields: Relation<CustomField[]>;
}

/** Space마다 누가 어떤 권한으로 접근하는지. 관리자는 설정과 멤버, 편집자는 태스크, 보기 전용은 읽기만 한다. */
@Entity()
@Unique(['spaceId', 'userId'])
export class SpaceMember {
  @PrimaryGeneratedColumn() id: number;
  @Column() spaceId: number;
  @ManyToOne(() => Space, (s) => s.members, { onDelete: 'CASCADE' }) space: Relation<Space>;
  @Column() userId: number;
  @ManyToOne(() => User, { onDelete: 'CASCADE' }) user: Relation<User>;
  @Column('varchar') role: SpaceRole;
}

@Entity()
export class Status {
  @PrimaryGeneratedColumn() id: number;
  @Column() spaceId: number;
  @ManyToOne(() => Space, (s) => s.statuses, { onDelete: 'CASCADE' }) space: Relation<Space>;
  @Column() name: string;
  @Column() color: string;
  @Column('text') type: StatusType;
  @Column() position: number;
}

@Entity()
export class TaskList {
  @PrimaryGeneratedColumn() id: number;
  @Column() spaceId: number;
  @ManyToOne(() => Space, (s) => s.lists, { onDelete: 'CASCADE' }) space: Relation<Space>;
  @Column() name: string;
  /** 주소(URL)에 쓰는 코드. 만들 때 CodeSubscriber가 채운다. */
  @Column('varchar', { length: 6, nullable: true, unique: true }) code: string | null;
}

@Entity()
export class Tag {
  @PrimaryGeneratedColumn() id: number;
  @Column() spaceId: number;
  @ManyToOne(() => Space, (s) => s.tags, { onDelete: 'CASCADE' }) space: Relation<Space>;
  @Column() name: string;
  @Column() color: string;
}

/** Space마다 정의하는 사용자 필드. 값은 태스크별로 FieldValue에 저장한다. */
@Entity()
export class CustomField {
  @PrimaryGeneratedColumn() id: number;
  @Column() spaceId: number;
  @ManyToOne(() => Space, (s) => s.fields, { onDelete: 'CASCADE' }) space: Relation<Space>;
  @Column() name: string;
  @Column('text') type: FieldType;
  /** dropdown의 선택지. 다른 종류는 빈 배열 */
  @Column('simple-json') options: FieldOption[];
  @Column() position: number;
}

/** value는 JSON 문자열이다(문자열, 숫자, 불리언, 선택지 id). 값이 없으면 행을 두지 않는다. */
@Entity()
export class FieldValue {
  @PrimaryColumn() taskId: number;
  @PrimaryColumn() fieldId: number;
  @ManyToOne(() => Task, { onDelete: 'CASCADE' }) task: Relation<Task>;
  @ManyToOne(() => CustomField, { onDelete: 'CASCADE' }) field: Relation<CustomField>;
  @Column('text') value: string;
}

/** 다른 Space로 옮기기 전에 쓰던 ID. 예전 ID로도 같은 태스크가 열리게 한다. */
@Entity()
export class TaskKeyAlias {
  @PrimaryColumn('varchar', { length: 20 }) key: string;
  @Column() taskId: number;
  @ManyToOne(() => Task, { onDelete: 'CASCADE' }) task: Relation<Task>;
}

@Entity()
export class Task {
  @PrimaryGeneratedColumn() id: number;
  @Column('varchar', { length: 6, nullable: true, unique: true }) code: string | null;
  /** 사람이 주고받는 ID(예: POT-123). Space 접두어와 번호로 이루어진다. 접두어가 없는 Space의 태스크는 null이다. */
  @Column('varchar', { length: 20, nullable: true, unique: true }) key: string | null;
  @Column() listId: number;
  @ManyToOne(() => TaskList, { onDelete: 'CASCADE' }) list: Relation<TaskList>;
  @Column('integer', { nullable: true }) parentId: number | null;
  @ManyToOne(() => Task, (t) => t.subtasks, { onDelete: 'CASCADE' }) parent: Relation<Task> | null;
  @OneToMany(() => Task, (t) => t.parent) subtasks: Relation<Task[]>;
  @Column() statusId: number;
  @ManyToOne(() => Status, { onDelete: 'CASCADE' }) status: Relation<Status>;
  @Column() title: string;
  @Column({ default: '' }) description: string;
  /** 1 = Urgent, 2 = High, 3 = Normal, 4 = Low */
  @Column('integer', { nullable: true }) priority: number | null;
  /** YYYY-MM-DD */
  @Column('text', { nullable: true }) startDate: string | null;
  @Column('text', { nullable: true }) dueDate: string | null;
  @Column() position: number;
  @Column() createdById: number;
  @ManyToOne(() => User) createdBy: Relation<User>;
  @ManyToMany(() => User) @JoinTable() assignees: Relation<User[]>;
  @ManyToMany(() => Tag) @JoinTable() tags: Relation<Tag[]>;
  @OneToMany(() => Attachment, (a) => a.task) attachments: Relation<Attachment[]>;
  @Column({ default: false }) archived: boolean;
  @OneToMany(() => Dependency, (d) => d.task) waitingOn: Relation<Dependency[]>;
  @CreateDateColumn() createdAt: Date;
  @UpdateDateColumn() updatedAt: Date;
}

/** task는 dependsOn이 끝나기를 기다린다. */
@Entity()
export class Dependency {
  @PrimaryColumn() taskId: number;
  @PrimaryColumn() dependsOnId: number;
  @ManyToOne(() => Task, (t) => t.waitingOn, { onDelete: 'CASCADE' }) task: Relation<Task>;
  @ManyToOne(() => Task, { onDelete: 'CASCADE' }) dependsOn: Relation<Task>;
}

@Entity()
export class ChecklistItem {
  @PrimaryGeneratedColumn() id: number;
  @Column() taskId: number;
  @ManyToOne(() => Task, { onDelete: 'CASCADE' }) task: Relation<Task>;
  @Column() title: string;
  @Column({ default: false }) done: boolean;
}

@Entity()
export class Comment {
  @PrimaryGeneratedColumn() id: number;
  @Column() taskId: number;
  @ManyToOne(() => Task, { onDelete: 'CASCADE' }) task: Relation<Task>;
  @Column() userId: number;
  @ManyToOne(() => User) user: Relation<User>;
  @Column() body: string;
  @CreateDateColumn() createdAt: Date;
  @Column('datetime', { nullable: true }) editedAt: Date | null;
}

/** 설명이나 댓글에 단 이모지 반응. commentId가 없으면 태스크 설명에 단 것이다. 한 사람이 같은 이모지를 두 번 달 수 없다. */
@Entity()
@Index(['taskId', 'userId', 'emoji'], { unique: true, where: '"commentId" IS NULL' })
@Index(['commentId', 'userId', 'emoji'], { unique: true })
export class Reaction {
  @PrimaryGeneratedColumn() id: number;
  @Column() taskId: number;
  @ManyToOne(() => Task, { onDelete: 'CASCADE' }) task: Relation<Task>;
  @Column('integer', { nullable: true }) commentId: number | null;
  @ManyToOne(() => Comment, { onDelete: 'CASCADE' }) comment: Relation<Comment> | null;
  @Column() userId: number;
  @ManyToOne(() => User) user: Relation<User>;
  @Column() emoji: string;
}

@Entity()
export class Activity {
  @PrimaryGeneratedColumn() id: number;
  @Column() taskId: number;
  @ManyToOne(() => Task, { onDelete: 'CASCADE' }) task: Relation<Task>;
  @Column() userId: number;
  @ManyToOne(() => User) user: Relation<User>;
  /** created, status, title, description, priority, startDate, dueDate, assignees, tags, attachment, archived, list, waitingOn, custom:<필드 이름> */
  @Column() field: string;
  @Column('text', { nullable: true }) from: string | null;
  @Column('text', { nullable: true }) to: string | null;
  @CreateDateColumn() createdAt: Date;
}

/** 내가 포함된 태스크를 남이 바꾼 일. 댓글이면 commentId, 상태 변경이면 from과 to(상태 이름)가 있다. */
@Entity()
export class Notification {
  @PrimaryGeneratedColumn() id: number;
  /** 받는 사람 */
  @Index() @Column() userId: number;
  @ManyToOne(() => User) user: Relation<User>;
  @Column() taskId: number;
  @ManyToOne(() => Task, { onDelete: 'CASCADE' }) task: Relation<Task>;
  @Column() actorId: number;
  @ManyToOne(() => User) actor: Relation<User>;
  @Column('integer', { nullable: true }) commentId: number | null;
  @ManyToOne(() => Comment, { onDelete: 'CASCADE' }) comment: Relation<Comment> | null;
  @Column('text', { nullable: true }) from: string | null;
  @Column('text', { nullable: true }) to: string | null;
  @Column({ default: false }) read: boolean;
  @Column({ default: false }) archived: boolean;
  @CreateDateColumn() createdAt: Date;
}

@Entity()
export class Attachment {
  @PrimaryGeneratedColumn() id: number;
  @Column() taskId: number;
  @ManyToOne(() => Task, (t) => t.attachments, { onDelete: 'CASCADE' }) task: Relation<Task>;
  @Column() userId: number;
  @ManyToOne(() => User) user: Relation<User>;
  @Column() name: string;
  @Column() mime: string;
  @Column() size: number;
  /** 업로드 디렉터리 안의 파일명 */
  @Column({ select: false }) file: string;
  @CreateDateColumn() createdAt: Date;
}

/** 리스트와 태스크를 만들 때, 아직 없는 5자리 코드를 붙인다. */
@EventSubscriber()
export class CodeSubscriber implements EntitySubscriberInterface {
  async beforeInsert(event: InsertEvent<{ code?: string | null }>) {
    const target = event.metadata.target;
    if (target !== Task && target !== TaskList) return;
    const entity = event.entity;
    if (!entity || entity.code) return;
    do { entity.code = newCode(); } while (await event.manager.exists(target as typeof Task, { where: { code: entity.code } }));
  }
}

export const entities = [
  User, Setting, OffidiaDoc, Session, ApiKey, Space, SpaceMember, Status, TaskList, Tag, CustomField, FieldValue, Task, TaskKeyAlias, Dependency, ChecklistItem, Comment, Reaction, Activity, Notification, Attachment,
];
