import {
  Column, CreateDateColumn, Entity, JoinTable, ManyToMany, ManyToOne, OneToMany,
  PrimaryColumn, PrimaryGeneratedColumn, UpdateDateColumn, type Relation,
} from 'typeorm';

export type StatusType = 'open' | 'active' | 'done' | 'closed';

@Entity()
export class User {
  @PrimaryGeneratedColumn() id: number;
  @Column({ unique: true }) email: string;
  @Column() name: string;
  @Column() color: string;
  @Column({ select: false }) passwordHash: string;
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
}

@Entity()
export class Tag {
  @PrimaryGeneratedColumn() id: number;
  @Column() spaceId: number;
  @ManyToOne(() => Space, (s) => s.tags, { onDelete: 'CASCADE' }) space: Relation<Space>;
  @Column() name: string;
  @Column() color: string;
}

@Entity()
export class Task {
  @PrimaryGeneratedColumn() id: number;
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
  /** created, status, title, description, priority, startDate, dueDate, assignees, tags, attachment, archived, list, waitingOn */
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

export const entities = [
  User, Session, Space, Status, TaskList, Tag, Task, Dependency, ChecklistItem, Comment, Activity, Attachment,
];
