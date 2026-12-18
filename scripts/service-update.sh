#!/usr/bin/env bash
set -euo pipefail

# 운영 Mac에서 실행한다. 개발 Mac의 release.sh 가 SSH 로 bare 저장소에서 이 파일을 꺼내 실행하므로, 자기 위치에
# 기대지 않고 배포 홈·bare 저장소 경로만 쓴다.
#   releases/<sha> 에 커밋을 꺼내 빌드 → DB 백업 → current 전환 → pm2 reload → smoke
#   smoke 실패 → current 를 직전 릴리스로 되돌린다. DB(SQLite)는 되돌리지 않는다.
dry_run=false
force=false
while [[ ${1:-} == --* ]]; do
  case $1 in
    --dry-run) dry_run=true ;;
    --force) force=true ;;
    *) echo "알 수 없는 옵션: $1" >&2; exit 2 ;;
  esac
  shift
done

HOME_DIR=${TASKUP_HOME:-$HOME/workspace/task-up-production}
GIT_DIR=${TASKUP_GIT_DIR:-$HOME/task-up.git}
BRANCH=${RELEASE_BRANCH:-release}
KEEP=${KEEP:-3}
SITE_URL=${SITE_URL:-https://task.gyuha.com}
API_LOCAL=${API_LOCAL:-http://127.0.0.1:4310}
mkdir -p "$HOME_DIR"
HOME_DIR=$(cd "$HOME_DIR" && pwd)   # SSH 가 넘기는 홈 기준 상대 경로도 받되, current 링크는 절대 경로로 건다
STATE_FILE=$HOME_DIR/.deployed-tag
HISTORY=$HOME_DIR/.deploy-history
RELEASES=$HOME_DIR/releases
CURRENT=$HOME_DIR/current
DATA=$HOME_DIR/data
BACKUPS=$HOME_DIR/backups
export TASKUP_HOME=$HOME_DIR

target=$(git --git-dir "$GIT_DIR" rev-parse --verify --quiet "refs/heads/$BRANCH") || {
  echo "배포 브랜치가 없습니다: $GIT_DIR $BRANCH" >&2; exit 2; }
deployed=""
[[ -f $STATE_FILE ]] && deployed=$(<"$STATE_FILE")
if [[ $deployed == "$target" ]]; then
  echo "이미 최신입니다: $target"
  exit 0
fi
if [[ -n $deployed ]] && ! git --git-dir "$GIT_DIR" merge-base --is-ancestor "$deployed" "$target" 2>/dev/null; then
  $force || { echo "배포가 되감깁니다($deployed → $target). 의도한 경우에만 --force 를 붙이세요" >&2; exit 2; }
fi

previous=""
[[ -L $CURRENT ]] && previous=$(basename "$(readlink "$CURRENT")")
rel=$RELEASES/$target

if $dry_run; then
  printf '배포 예정: %s (현재 %s)\n' "$target" "${deployed:-없음}"
  printf '릴리스: %s\n' "$rel"
  printf '빌드: pnpm install --frozen-lockfile · pnpm --filter api build · pnpm --filter web build\n'
  printf 'DB 백업(%s) → current -> %s → pm2 startOrReload (taskup-api 4310, 웹은 Caddy 정적 서빙)\n' "$BACKUPS" "$rel"
  exit 0
fi

# ── 1. 릴리스 꺼내기와 빌드. 여기까지 실패하면 current·pm2·DB 는 그대로다. ────────────────
mkdir -p "$RELEASES" "$DATA" "$BACKUPS"
[[ $rel -ef $CURRENT ]] && { echo "current 가 가리키는 릴리스는 다시 빌드하지 않습니다: $rel" >&2; exit 2; }
rm -rf "$rel"
mkdir -p "$rel"
git --git-dir "$GIT_DIR" archive "$target" | tar -x -C "$rel"
if ! ( cd "$rel" && pnpm install --frozen-lockfile && pnpm --filter api build && pnpm --filter web build ); then
  rm -rf "$rel"
  echo "빌드 실패: 배포하지 않습니다 ($target). 서비스·DB 는 그대로입니다." >&2
  exit 1
fi

# ── 2. DB 백업. SQLite 는 스키마를 앱이 시작할 때 맞추므로(synchronize) 별도 마이그레이션 단계가 없다. ──
if [[ -f $DATA/task-up.sqlite ]]; then
  backup=$BACKUPS/task-up-$(date +%Y%m%d-%H%M%S)-${previous:-none}.sqlite
  sqlite3 "$DATA/task-up.sqlite" ".backup '$backup'"
  ls -1t "$BACKUPS"/task-up-*.sqlite | tail -n +31 | xargs -I{} rm -f {}   # 최근 30개만 남긴다
fi

# ── 3. 전환 → smoke ──────────────────────────────────────────────────────────────
smoke() {  # 웹은 200, API 는 로그인 전이라 401 이 정상이다
  local code
  curl --fail --silent --show-error --retry 6 --retry-delay 5 --retry-all-errors \
    --connect-timeout 5 --max-time 60 "$SITE_URL/" >/dev/null || return 1
  for _ in 1 2 3 4 5 6; do
    code=$(curl --silent --output /dev/null --write-out '%{http_code}' --max-time 10 "$API_LOCAL/api/auth/me" || true)
    [[ $code == 401 || $code == 200 ]] && return 0
    sleep 5
  done
  return 1
}
start_apps() { pm2 startOrReload "$CURRENT/ecosystem.config.cjs" --update-env && pm2 save; }

ln -sfn "$rel" "$CURRENT"
if start_apps && smoke; then
  printf '%s\n' "$target" >"$STATE_FILE"
  printf '%s\n' "$target" >>"$HISTORY"
else
  if [[ -n $previous && -d $RELEASES/$previous ]]; then
    echo "배포 실패: 앱을 직전 릴리스 $previous 로 되돌립니다(DB 는 그대로)" >&2
    ln -sfn "$RELEASES/$previous" "$CURRENT"
    start_apps && smoke || echo "되돌린 뒤 smoke 도 실패했습니다" >&2
  else
    echo "첫 배포 실패: pm2 앱을 내리고 current 링크를 지웁니다" >&2
    pm2 delete taskup-api || true
    rm -f "$CURRENT"
  fi
  echo "DB 는 복원하지 않았습니다. 필요하면 $BACKUPS 의 백업을 사람이 복원하세요." >&2
  exit 1
fi

# ── 4. 정리: 배포 기록 기준 최근 KEEP개(현재 포함)와 직전 릴리스만 남긴다 ─────────────────
keep=$(tail -r "$HISTORY" 2>/dev/null | awk '!seen[$0]++' | head -n "$KEEP")
for dir in "$RELEASES"/*; do
  [[ -d $dir ]] || continue
  sha=$(basename "$dir")
  [[ $sha == "$target" || $sha == "$previous" ]] && continue
  grep -qx "$sha" <<<"$keep" && continue
  rm -rf "$dir"
done
echo "배포 완료: $target"
