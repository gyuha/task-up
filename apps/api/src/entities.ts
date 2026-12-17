import {
  Column, CreateDateColumn, Entity, EntitySubscriberInterface, EventSubscriber, type InsertEvent, JoinTable, ManyToMany, ManyToOne, OneToMany,
  PrimaryColumn, PrimaryGeneratedColumn, UpdateDateColumn, type Relation,
} from 'typeorm';

export type UserRole = 'admin' | 'member';
export type UserStatus = 'pending' | 'active' | 'disabled';
export type StatusType = 'open' | 'active' | 'done' | 'closed';
export const FIELD_TYPES = ['text', 'number', 'dropdown', 'checkbox', 'date', 'url'] as const;
export type FieldType = (typeof FIELD_TYPES)[number];
export type FieldOption = { id: number; name: string; color: string };

const CODE_CHARS = 'abcdefghijklmnopqrstuvwxyz0123456789';
/** 주소에 쓰는 5자리 영문자·숫자 코드. 숫자 id와 섞이지 않게 영문자를 하나 이상 넣는다. */
export function newCode() {
  for (;;) {
    const code = Array.from({ length: 5 }, () => CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]).join('');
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

/** Docs 페이지. 일반 페이지이거나 데이터베이스(kind)이고, 데이터베이스의 행은 그 데이터베이스를 부모로 둔 페이지다(inDb). */
@Entity()
export class DocPage {
  @PrimaryGeneratedColumn() id: number;
  @Column('varchar', { length: 5, nullable: true, unique: true }) code: string | null;
  @Column('int', { nullable: true }) parentId: number | null;
  @Column('float', { default: 0 }) position: number;
  @Column({ default: '' }) title: string;
  @Column({ default: '' }) icon: string;
  /** 'c:<색 이름>' 또는 'g:<그라디언트 이름>' */
  @Column({ default: '' }) cover: string;
  @Column({ default: 'sans' }) font: string;
  @Column({ default: false }) fullWidth: boolean;
  @Column('varchar', { default: 'page' }) kind: 'page' | 'database';
  @Column({ default: false }) inDb: boolean;
  /** TipTap 문서(JSON 문자열) */
  @Column('text', { default: '' }) content: string;
  /** 검색용으로 content에서 뽑은 글 */
  @Column('text', { default: '' }) plain: string;
  /** 데이터베이스 정의 { props, views } (JSON 문자열) */
  @Column('text', { nullable: true }) db: string | null;
  /** 데이터베이스 행의 속성 값 { 속성 id: 값 } (JSON 문자열) */
  @Column('text', { default: '{}' }) props: string;
  @Column({ default: 1 }) rev: number;
  @Column('datetime', { nullable: true }) trashedAt: Date | null;
  /** 함께 휴지통에 간 묶음의 대표 페이지 id. 복원은 이 묶음 단위로 한다. */
  @Column('int', { nullable: true }) trashedWith: number | null;
  @Column('int', { nullable: true }) createdById: number | null;
  @Column('int', { nullable: true }) updatedById: number | null;
  @CreateDateColumn() createdAt: Date;
  @Column('datetime', { default: () => 'CURRENT_TIMESTAMP' }) updatedAt: Date;
}

@Entity()
export class DocFavorite {
  @PrimaryColumn() userId: number;
  @PrimaryColumn() pageId: number;
}

@Entity()
export class DocComment {
  @PrimaryGeneratedColumn() id: number;
  @Column() pageId: number;
  @Column('int', { nullable: true }) parentId: number | null;
  @Column() userId: number;
  @Column('text') body: string;
  @Column({ default: false }) resolved: boolean;
  @CreateDateColumn() createdAt: Date;
  @Column('datetime', { nullable: true }) editedAt: Date | null;
}

@Entity()
export class DocVersion {
  @PrimaryGeneratedColumn() id: number;
  @Column() pageId: number;
  @Column() title: string;
  @Column('text') content: string;
  @Column('int', { nullable: true }) createdById: number | null;
  @CreateDateColumn() createdAt: Date;
}

@Entity()
export class DocTemplate {
  @PrimaryGeneratedColumn() id: number;
  @Column() name: string;
  @Column({ default: '' }) icon: string;
  @Column('text') content: string;
  @Column('int', { nullable: true }) createdById: number | null;
}

@Entity()
export class DocAsset {
  @PrimaryGeneratedColumn() id: number;
  @Column() pageId: number;
  @Column() name: string;
  @Column() mime: string;
  @Column() size: number;
  @Column() file: string;
  @CreateDateColumn() createdAt: Date;
}

@Entity()
export class Session {
  @PrimaryColumn() tokenHash: string;
  @Column() userId: number;
  @ManyToOne(() => User, { onDelete: 'CASCADE' }) user: Relation<User>;
  @Column('integer') expiresAt: number;
}

@Entity()
export class Space {
  @PrimaryGeneratedColumn() id: number;
  @Column() name: string;
  @Column() color: string;
  @OneToMany(() => Status, (s) => s.space) statuses: Relation<Status[]>;
  @OneToMany(() => TaskList, (l) => l.space) lists: Relation<TaskList[]>;
  @OneToMany(() => Tag, (t) => t.space) tags: Relation<Tag[]>;
  @OneToMany(() => CustomField, (f) => f.space) fields: Relation<CustomField[]>;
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
  @Column('varchar', { length: 5, nullable: true, unique: true }) code: string | null;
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

@Entity()
export class Task {
  @PrimaryGeneratedColumn() id: number;
  @Column('varchar', { length: 5, nullable: true, unique: true }) code: string | null;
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
    if (target !== Task && target !== TaskList && target !== DocPage) return;
    const entity = event.entity;
    if (!entity || entity.code) return;
    do { entity.code = newCode(); } while (await event.manager.exists(target as typeof Task, { where: { code: entity.code } }));
  }
}

export const entities = [
  User, Setting, DocPage, DocFavorite, DocComment, DocVersion, DocTemplate, DocAsset, Session, Space, Status, TaskList, Tag, CustomField, FieldValue, Task, Dependency, ChecklistItem, Comment, Activity, Attachment,
];
