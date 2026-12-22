import 'reflect-metadata';
import { DataSource } from 'typeorm';
import { AccessService } from './access.js';
import { hashPassword } from './auth.js';
import { createApp } from './app.js';
import { ChecklistItem, Comment, Space, Tag, Task, User } from './entities.js';
import { SpacesService } from './spaces.js';
import { TasksService } from './tasks.js';

const day = (offset: number) => {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const app = await createApp();
await app.init();
const db = app.get(DataSource);

if (await db.getRepository(User).count()) {
  console.log('이미 사용자가 있어 시드를 건너뜁니다.');
} else {
  const passwordHash = await hashPassword('taskup1234');
  const [mina, jun] = await db.getRepository(User).save([
    { email: 'mina@taskup.local', name: 'Mina Seo', color: '#40b8a0', passwordHash },
    { email: 'jun@taskup.local', name: 'Jun Park', color: '#ab4aba', passwordHash },
  ]);
  const { id: spaceId } = await app.get(SpacesService).create({ name: 'Workshop', prefix: 'WS' }, mina.id);
  await app.get(AccessService).setMember(spaceId, jun.id, 'editor');
  const space = await db.getRepository(Space).findOneOrFail({ where: { id: spaceId }, relations: { statuses: true, lists: true } });
  const [site, admin, buy] = await db.getRepository(Tag).save([
    { spaceId, name: 'site', color: '#fff152' },
    { spaceId, name: 'admin', color: '#e8e8e8' },
    { spaceId, name: '구매', color: '#ddf3e4' },
  ]);
  const tasks = app.get(TasksService);
  const add = (status: string, title: string, rest: object = {}) =>
    tasks.create(space.lists[0].id, { title, statusId: space.statuses.find((s) => s.name === status)!.id, ...rest }, mina);

  await add('진행중', '온라인 스토어 설정', { assigneeIds: [jun.id], startDate: day(-2), dueDate: day(1), priority: 2 });
  await add('진행중', '메인 화면 개선', { assigneeIds: [mina.id], tagIds: [site.id], startDate: day(-1), dueDate: day(3) });
  await add('진행중', '상품 연결 기능', { assigneeIds: [mina.id], tagIds: [site.id], description: '상품과 스토어를 연결합니다.' });
  const pay = await add('진행중', '결제 모듈 연동', {
    assigneeIds: [mina.id], tagIds: [site.id, admin.id], priority: 1, startDate: day(2), dueDate: day(5),
    description: '샌드박스 환경에서 결제 승인과 취소 흐름을 확인합니다.',
  });
  await add('진행중', '소재 색상 정하기', { assigneeIds: [mina.id], tagIds: [buy.id], description: '후보 세 가지를 비교합니다.' });
  await add('진행중', '소재 구매', { assigneeIds: [jun.id], tagIds: [buy.id], dueDate: day(4) });
  for (const title of ['서랍 상품 설명 보강', '트레이 상품 설명 보강', '주문 제작 가격 협의', '맞춤 상품 출력 테스트']) {
    await add('할일', title, { assigneeIds: [mina.id, jun.id] });
  }
  await add('할일', '업무 자동화 검토', { assigneeIds: [mina.id], priority: 3 });
  await add('할일', '구매 페이지 문구 수정');
  await add('할일', '가격과 공개 시기 결정', { dueDate: day(-1) });
  for (const title of ['결제 운영 전환', '서버 호스팅', '상품 소개 영상 제작']) await add('할일', title, { assigneeIds: [mina.id] });
  for (const title of ['배수구 만들기', '벌집 바구니', '옆면 모양 검토']) await add('할일', title, { assigneeIds: [mina.id] });
  await add('종료', '도메인 연결', { assigneeIds: [mina.id] });

  await tasks.create(space.lists[0].id, { title: '취소 응답 처리', parentId: pay.id }, mina);
  await db.getRepository(ChecklistItem).insert([
    { taskId: pay.id, title: '테스트 키 발급', done: true },
    { taskId: pay.id, title: '실패 화면 확인' },
  ]);
  await db.getRepository(Comment).insert({ taskId: pay.id, userId: jun.id, body: '승인 흐름부터 확인하겠습니다.' });
  console.log(`시드 완료: 태스크 ${await db.getRepository(Task).count()}개. 로그인: mina@taskup.local / taskup1234`);
}
await app.close();
