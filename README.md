# Task Up

ClickUp의 이슈 관리 화면을 재현한 로컬용 웹 앱입니다. 프론트엔드는 React, 백엔드는 NestJS, 데이터베이스는 SQLite를 사용합니다.

## 실행

Node.js 22 이상과 pnpm이 필요합니다.

```bash
pnpm install
pnpm seed   # 선택: 예제 데이터
pnpm dev
```

http://localhost:5310 에 접속합니다. 예제 데이터를 넣었다면 `mina@taskup.local` / `taskup1234`로 로그인할 수 있고, 넣지 않았다면 새로 가입합니다.

[Task](https://taskfile.dev)를 설치했다면 같은 명령을 `Taskfile.yml`로 실행할 수 있습니다. `task`만 입력하면 전체 목록이 나옵니다.

```bash
task install
task seed   # 선택: 예제 데이터
task dev
```

## 기능

- 뷰: List, Board, Table, Calendar, Gantt, Timeline
- 태스크: 상태, 담당자, 시작일과 마감일, 우선순위, 태그, 설명, 서브태스크, 체크리스트, 첨부, 댓글, 활동 기록
- 태스크 간 종속 관계(다른 리스트 포함, Gantt에 선으로 표시), 다른 리스트로 이동, 보관과 복원, 내 댓글 수정
- 설명 편집기: `/`로 여는 블록 메뉴(제목, 글머리·번호 목록, 체크리스트, 인용, 코드, 구분선, 안내 상자, 열, 토글, 버튼, 이미지·파일 올리기)와 선택 시 서식 도구. 설명은 JSON 문서로 저장하고, 예전 일반 텍스트도 그대로 읽습니다. + Task 창의 설명은 일반 텍스트입니다.
- 검색, AND/OR 조건 필터, 끌어서 상태·순서·일정 변경
- List: 그룹 기준, 정렬, 열 선택, 여러 태스크 일괄 변경과 삭제(보기 설정은 브라우저에 저장)
- Calendar 월·주 단위, Gantt 일·주·월 단위
- Space별 상태 추가, 이름·색·순서 변경, 삭제
- Space별 커스텀 필드(텍스트·숫자·드롭다운·체크박스·날짜·URL) 추가, 이름·순서 변경, 삭제. 값은 태스크 상세, List·Table 열, Board 카드에 나타납니다. 필드 종류는 만든 뒤 바꿀 수 없고, 필드로 필터·정렬·그룹은 아직 없습니다.
- Space와 List 생성, 이름 변경, 삭제

## 여러 사람이 함께 쓸 때

- 다른 사람의 변경이 새로고침 없이 나타나고, 같은 리스트나 태스크를 보는 사람과 편집 중인 항목이 표시됩니다.
- 서로 다른 항목을 동시에 바꾸면 모두 남습니다. 담당자와 태그는 각자 더하고 뺀 것을 합칩니다.
- 제목과 설명은 그사이 남이 바꿨다면 덮어쓰지 않고 어느 쪽을 쓸지 묻습니다.
- 상태, 우선순위, 날짜는 마지막에 저장한 값이 남습니다.
- 연결이 끊기면 안내를 띄우고 다시 연결하며, 그사이 놓친 변경을 읽어 옵니다.

변경 알림은 API 프로세스 메모리로 전달하므로 API는 한 프로세스로 실행해야 합니다. 설계 근거는 `docs/clickup-realtime.md`에 있습니다.

## 구조

| 경로 | 내용 |
|---|---|
| `apps/api` | NestJS API. 데이터는 `apps/api/data/`에 저장 |
| `apps/web` | React 앱(Vite) |
| `e2e` | Playwright 기능·레이아웃 검사 |
| `docs/clickup-measurements.md` | 원본 화면 실측값 |
| `docs/clickup-realtime.md` | 원본의 동시성 방식 분석과 설계 |

API 환경 변수: `PORT`(4310), `HOST`(127.0.0.1), `DATA_DIR`(`data`), `COOKIE_SECURE`(`true`면 HTTPS 전용 쿠키)

## 검사

```bash
pnpm test:api
pnpm typecheck && pnpm build
pnpm exec playwright install chromium   # 처음 한 번
pnpm test:e2e
pnpm test:layout
```

Task로는 `task test`가 타입 검사, 빌드, API 테스트, e2e, 레이아웃 검사를 순서대로 실행합니다. 빌드 산출물과 테스트 결과는 `task clean`으로 지웁니다(`node_modules`와 `data/`는 그대로 둡니다).

## 외부에 공개하기 전에

- 누구나 가입할 수 있고, 가입한 모든 사용자가 모든 Space를 보고 바꿀 수 있습니다.
- 로그인 시도 횟수를 제한하지 않습니다.
- 테이블 구조를 시작할 때 자동으로 맞춥니다(`synchronize: true`). 운영 데이터가 생기면 마이그레이션으로 바꿔야 합니다.
