# 배포 가이드

task-up은 fixdrawer.com과 **같은 운영 Mac**(SSH 별칭 `fixdrawer-prod`)에 같은 방식으로 배포한다. 레지스트리도 Docker도
쓰지 않는다. 개발 Mac이 배포할 커밋을 운영 Mac의 bare 저장소로 SSH `git push`하면, 운영 Mac이 그 커밋을 커밋별 폴더에
꺼내 직접 빌드하고 pm2로 교체 실행한다. 주소는 https://task.gyuha.com 이다.

## 구성

| 대상 | 실행 |
|---|---|
| 웹 (`apps/web`, Vite 정적 빌드) | 호스트 Caddy가 `current/apps/web/dist`를 직접 서빙 (SPA 폴백) |
| API (`apps/api`, NestJS) | pm2 `taskup-api`, 127.0.0.1:4310. Caddy가 `/api/*`(WebSocket `/api/live` 포함)를 프록시 |
| 데이터 | SQLite와 업로드: 배포 홈의 `data/` (`DATA_DIR`). 릴리스 밖이라 배포해도 남는다 |

| 위치 | 역할 |
|---|---|
| 개발 Mac `~/workspace/task-up` | `main` 작업 트리. 여기서 `task release`를 실행한다 |
| 운영 Mac `~/task-up.git` | bare 저장소. `release` 브랜치가 "지금 배포 대상"이다 |
| 운영 Mac `~/workspace/task-up-production` | 배포 홈. `releases/<sha>/`, `current` 링크, `data/`, `backups/`, `.deployed-tag` |
| 운영 Mac `/opt/homebrew/etc/caddy/sites/task.gyuha.com.caddy` | Caddy 사이트 설정 (참조본: `deploy/task.gyuha.com.caddy`) |

## 평소 배포

배포할 커밋이 `origin/main`에 있고 작업 트리가 깨끗해야 한다.

```sh
git checkout main && git pull
task release:dry-run      # 배포할 SHA·운영의 현재 SHA·실행될 명령만 출력
task release              # 실제 배포
```

`task release`의 순서:

1. 현재 HEAD를 운영 bare 저장소의 `release` 브랜치로 push한다(커밋 안 된 변경, `origin/main`에 없는 커밋, 되감기는 거부).
2. SSH로 그 커밋의 `scripts/service-update.sh`를 꺼내 실행한다.
3. 운영 Mac이 `releases/<sha>`에 풀고 `pnpm install --frozen-lockfile`, api·web 빌드를 한다. 이 동안 기존 앱은 계속 서비스한다.
4. SQLite를 `backups/`로 백업한다(최근 30개 유지). 스키마는 앱이 시작할 때 맞춘다(`synchronize`).
5. `current`를 새 릴리스로 바꾸고 `pm2 startOrReload` → smoke(웹 200, API `/api/auth/me` 401/200).
6. smoke가 실패하면 `current`를 직전 릴리스로 되돌린다. **DB는 되돌리지 않는다.**

## 확인

```sh
curl -fsS https://task.gyuha.com >/dev/null
ssh fixdrawer-prod 'export PATH=/opt/homebrew/bin:$PATH; pm2 ls; cat ~/workspace/task-up-production/.deployed-tag'
```

## 수동 롤백

```sh
cd ~/workspace/task-up-production
ln -sfn "$PWD/releases/<이전-sha>" current
pm2 startOrReload current/ecosystem.config.cjs --update-env && pm2 save
```

## 운영 서버 1회 설정

```sh
# 운영 Mac
git init --bare ~/task-up.git
mkdir -p ~/workspace/task-up-production
# Caddy: deploy/task.gyuha.com.caddy 를 /opt/homebrew/etc/caddy/sites/ 에 두고
caddy validate --config /opt/homebrew/etc/Caddyfile && caddy reload --config /opt/homebrew/etc/Caddyfile
```

`task.gyuha.com`의 DNS가 운영 Mac의 공인 IP를 가리켜야 TLS 인증서가 발급된다. 가입은 관리자가 설정 화면의 "가입 허용"에서 막는다(사용자가 없을 때 첫 관리자 가입만 예외). 가입을 막은 뒤 사람을 추가하려면 `pnpm create-admin`을 쓰거나 잠시 가입을 연다. 첫 관리자 계정은 첫 가입자가 되거나
운영 Mac의 `~/workspace/task-up-production/current`에서 `DATA_DIR=../data pnpm create-admin`으로 만든다.

설정값은 `scripts/release.sh`의 환경 변수(`DEPLOY_SSH_HOST`, `DEPLOY_GIT_DIR`, `DEPLOY_APP_DIR`, `RELEASE_BRANCH`)로 바꿀 수 있다.
