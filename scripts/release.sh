#!/usr/bin/env bash
set -euo pipefail

# 개발 Mac에서 실행한다. HEAD를 운영 Mac의 bare 저장소 release 브랜치로 SSH push하고, 이어서 SSH로 그 커밋의
# scripts/service-update.sh 를 꺼내 실행한다. 운영 Mac이 그 SHA로 직접 빌드해 pm2 로 띄운다.
# fixdrawer.com 과 같은 방식이다(레지스트리·Docker 이미지 없음).
cd "$(dirname "$0")/.."

dry_run=false
allow_rewind=false
while [[ ${1:-} == --* ]]; do
  case $1 in
    --dry-run) dry_run=true ;;
    --allow-rewind) allow_rewind=true ;;
    *) echo "알 수 없는 옵션: $1" >&2; exit 2 ;;
  esac
  shift
done

RELEASE_BRANCH=${RELEASE_BRANCH:-release}
DEPLOY_SSH_HOST=${DEPLOY_SSH_HOST:-fixdrawer-prod}      # ~/.ssh/config 의 호스트 별칭 (fixdrawer 와 같은 운영 Mac)
DEPLOY_GIT_DIR=${DEPLOY_GIT_DIR:-task-up.git}           # 운영 Mac 홈 기준 bare 저장소
DEPLOY_APP_DIR=${DEPLOY_APP_DIR:-workspace/task-up-production}  # 운영 Mac 홈 기준 배포 홈
remote="$DEPLOY_SSH_HOST:$DEPLOY_GIT_DIR"

head_sha=$(git rev-parse HEAD)
target=${1:-$head_sha}
[[ $target =~ ^([0-9a-fA-F]{40}|[0-9a-fA-F]{64})$ ]] || { echo "full git SHA(40/64자리 hex)여야 합니다" >&2; exit 2; }
[[ $target == "$head_sha" ]] || { echo "배포 대상은 현재 HEAD여야 합니다: $head_sha" >&2; exit 2; }
git diff --quiet -- || { echo "tracked worktree 변경을 커밋한 뒤 배포하세요" >&2; exit 2; }
git diff --cached --quiet -- || { echo "staged 변경을 커밋한 뒤 배포하세요" >&2; exit 2; }

git fetch --quiet origin main
git merge-base --is-ancestor "$target" origin/main || { echo "origin/main에 포함된 커밋만 배포합니다" >&2; exit 2; }

release_sha=$(git ls-remote "$remote" "refs/heads/$RELEASE_BRANCH" | awk '{print $1}')
if [[ -n $release_sha && $release_sha != "$target" ]] && ! git merge-base --is-ancestor "$release_sha" "$target"; then
  $allow_rewind || { echo "배포 브랜치가 되감깁니다($release_sha → $target). 의도한 경우에만 --allow-rewind 를 붙이세요" >&2; exit 2; }
fi

force_flag=""
$allow_rewind && force_flag=" --force"
# SSH 원격 명령은 PATH 가 /usr/bin:/bin 뿐이라 Homebrew(node·pnpm·pm2)·/usr/local/bin 을 앞에 붙인다.
remote_path='/opt/homebrew/bin:/usr/local/bin'
remote_script='$HOME/.taskup-service-update.sh'
update=(ssh "$DEPLOY_SSH_HOST" "export PATH=$remote_path:\$PATH && git --git-dir=$DEPLOY_GIT_DIR show refs/heads/$RELEASE_BRANCH:scripts/service-update.sh > $remote_script && TASKUP_GIT_DIR=$DEPLOY_GIT_DIR TASKUP_HOME=$DEPLOY_APP_DIR RELEASE_BRANCH=$RELEASE_BRANCH bash $remote_script$force_flag")
if $dry_run; then
  printf '배포 대상: %s (운영 release %s)\n' "$target" "${release_sha:-없음}"
  printf 'git push %s %s:refs/heads/%s\n' "$remote" "$target" "$RELEASE_BRANCH"
  printf '%s\n' "${update[*]}"
  exit 0
fi

push=(git push "$remote" "$target:refs/heads/$RELEASE_BRANCH")
if [[ -n $release_sha ]] && $allow_rewind; then
  push=(git push "--force-with-lease=refs/heads/$RELEASE_BRANCH:$release_sha" "$remote" "$target:refs/heads/$RELEASE_BRANCH")
fi
"${push[@]}"
echo "배포 브랜치 갱신: $remote $RELEASE_BRANCH → $target"
"${update[@]}"
