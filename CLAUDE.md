# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

Task Up은 ClickUp 이슈 관리 화면을 재현한 웹 앱이다(React + NestJS + SQLite, pnpm 워크스페이스). 사용자 대상 설명은 `README.md`, 배포는 `DEPLOY.md`에 있다. 문서와 UI 문구는 한국어가 기본이다.

## 명령

```bash
pnpm install
pnpm dev                    # api(4310) + web(5310) 동시 실행. 웹은 /api 를 api 로 프록시(ws 포함)
pnpm seed                   # 예제 데이터 (mina@taskup.local / taskup1234)
pnpm create-admin --email a@b.co --name 관리자   # 관리자 생성/승격 (--promote: 승격만)
pnpm typecheck              # api + web + e2e
pnpm build

pnpm test:api                                          # vitest (apps/api/test)
pnpm --filter api exec vitest run test/api.test.ts -t "소프트 삭제"   # 단일 파일/테스트
pnpm test:e2e               # Playwright 기능 검사 (layout 제외)
pnpm test:layout            # 원본과 픽셀 비교하는 레이아웃 검사
pnpm exec playwright test e2e/core.spec.ts:51          # 단일 e2e
task test                   # typecheck → build → api → e2e → layout 전체
task release                # 운영 배포 (먼저 task release:dry-run)
```

lint 도구는 없다. e2e는 임시 `DATA_DIR`로 api(4311)·web(5311)을 새로 빌드해 띄우므로 개발 서버와 충돌하지 않지만 첫 실행이 느리다.

## 구조

- `apps/api` — NestJS 12 + TypeORM + better-sqlite3. 모듈 분리 없이 `app.ts` 한 곳에서 연결한다. 컨트롤러와 서비스는 도메인별 한 파일이다: `tasks.ts`, `spaces.ts`(Space·List·상태·태그·필드·멤버), `docs.ts`, `admin.ts`(설정·사용자), `auth.ts`(세션 쿠키·API 키).
- `apps/web` — React + Vite + TanStack Query. 서버 상태는 `api.ts`의 훅이 전부 가진다.
- `e2e` — Playwright. `docs/clickup-measurements.md`의 원본 실측값과 비교한다.
- `skills/task-up` — 개인 API 키(Settings → API Keys)로 이 앱의 Space·태스크·Docs를 다루는 에이전트 스킬.

### 알아둘 설계

- **DB 스키마는 `synchronize: true`.** 엔티티(`entities.ts`)를 고치면 앱 시작 때 테이블이 바뀐다. 마이그레이션이 없으므로 컬럼 추가는 기본값을 주고, 되돌릴 수 없는 변경은 피한다. 운영 배포는 그 직전에 SQLite를 백업한다.
- **실시간은 프로세스 메모리.** `live.ts`가 WebSocket(`/api/live`)으로 "무엇이 바뀌었는지"만 알리고(`Change`: listId/taskId), 화면이 해당 쿼리를 다시 읽는다. 그래서 API는 반드시 단일 프로세스다. 서비스 쓰기 끝에 `live.changed()`를 호출하는 것이 규칙이다. 접속자 위치·편집 중 표시도 같은 소켓이 처리한다. 설계 근거는 `docs/clickup-realtime.md`.
- **동시 편집.** 제목·설명은 낙관적 잠금처럼 충돌하면 사용자에게 묻고(`ConflictDialog`), 담당자·태그는 각자 더하고 뺀 것을 합치며(`mergeIds`), 상태·우선순위·날짜는 마지막 저장이 이긴다.
- **권한은 두 층.** 사용자 역할(`admin`/`member`)과 Space 멤버 역할(`admin`/`editor`/`viewer`). 서버 검사는 `AccessService.guard(user, 'space', id, 최소역할)`로 하고, 워크스페이스 관리자는 모든 Space의 관리자다. 마지막 Space 관리자 강등·제거는 서버가 막는다. 새 엔드포인트는 반드시 `guard`를 거친다.
- **알림.** 태스크의 상태가 바뀌거나 댓글이 달리면 `NotificationsService.notify`가 담당자·만든 사람·댓글 쓴 사람(바꾼 본인 제외)에게 `Notification`을 만들고, `live.notify`로 그 사람의 화면에만 알린다. 알림함은 모든 Space를 합친 하나이고 Space는 필터다. 볼 수 없게 된 Space의 알림은 읽을 때 거른다.
- **반응.** `Reaction`은 댓글 또는 태스크 설명(`commentId`가 null)에 단 이모지다. `PUT tasks/:id/reactions`·`PUT comments/:id/reactions`에 `{emoji, on}`을 보낸다. 선택 창(`Reactions.tsx`)의 이모지 자료는 `emojibase-data`를 창을 열 때 불러온다.
- **사용자 상태** `pending`/`active`/`disabled`/`deleted`. `deleted`는 소프트 삭제라 행은 남지만 목록·멤버·로그인에서 빠진다(`auth.members()`가 거른다). 이메일은 유니크로 남는다.
- **태스크 ID는 `Space.prefix`(대문자 2~6자, 만든 뒤 변경 불가)와 Space별 일련번호**(`POT-123`, `Task.key`). 번호는 `Space.taskSeq`가 올리며 지워도 줄지 않는다. 다른 Space로 옮기면 새 ID를 받고 예전 ID는 `TaskKeyAlias`로 계속 열린다. 접두어가 없는 예전 Space의 태스크는 `key`가 null이라 6자리 `code`(`CodeSubscriber`가 채움)를 주소에 쓴다. 숫자 id·5~6자리 코드·`key` 모두 `TasksService.idOf`가 받는다. 화면은 `taskRef(task)`(`key ?? code`)를 쓴다.
- **Docs**(`apps/web/src/docs`, `docs.ts`)는 offidia 기능을 다시 만든 독립 영역이다. 자체 스타일(`offidia.css`)과 i18n(`docs/i18n.ts`)을 쓴다.
- **Docs 공동 편집은 Yjs.** 서버 메모리의 Yjs 문서가 원본이고(`docs.ts`), `/api/docs/live` WebSocket으로 바뀐 부분과 커서만 오간다. DB에는 Yjs 상태(`state`)와 JSON(`content`)을 함께 저장한다. JSON과의 변환은 `apps/api/src/docs-sync.ts`를 서버와 웹이 함께 쓴다. 문서 타입에 id 있는 목록이나 여럿이 함께 쓸 글을 추가하면 그 파일의 `LISTS`·`TEXTS`에도 넣는다. 글 입력칸은 `docs/Synced.tsx`의 `SyncedInput`/`useSynced`로 만들어야 커서와 한글 조합이 지켜진다.
- **i18n.** 사이트 문구는 `i18n.tsx`의 `SITE_DICT`(ko/en 두 사전)에 같은 키로 넣는다. 컴포넌트는 `useI18n().t(key)`, React 밖은 `tr(key)`, `{name}` 치환은 `trf(key, name)`. 화면에 영어를 하드코딩하지 말 것. 영어 값은 e2e가 aria-label·텍스트로 직접 쓰므로 바꾸면 e2e가 깨진다.
- 스타일은 `apps/web/src/styles.css` 한 파일(전역 클래스)이다. 같은 클래스 이름이 파일 뒤쪽에서 다시 정의돼 덮어쓰는 일이 있었으니(`.field-label`) 추가 전에 `grep`한다.

## 테스트 주의

- e2e는 `locale: 'en-US'`, 뷰포트 1440×900으로 돈다. 그래서 영어 문구·aria-label이 테스트의 셀렉터다.
- `layout.spec.ts`는 원본과의 픽셀 위치(`near(...)`, 허용 오차 2px)를 단언한다. 레이아웃 CSS를 바꾸면 의도한 변경인지 확인하고 기대값을 함께 고친다. 일부 항목은 이미 어긋나 실패 상태일 수 있으니 변경 전후를 비교한다.
- API 테스트는 한 앱 인스턴스·DB를 공유하므로, 새 테스트의 사용자 이메일은 다른 테스트와 겹치지 않게 짓는다(겹치면 409).

## 배포

`scripts/release.sh`(= `task release`)는 현재 HEAD가 `origin/main`에 있고 작업 트리가 깨끗해야 동작한다. 운영 Mac의 bare 저장소 `release` 브랜치로 push한 뒤 SSH로 빌드·pm2 교체·smoke까지 한다. smoke가 실패하면 `current` 링크만 되돌리고 DB는 되돌리지 않는다. 절차와 수동 롤백은 `DEPLOY.md`.
