// 운영 Mac의 pm2 앱 정의. 저장소에 커밋되므로 비밀값은 두지 않는다(task-up은 비밀 환경변수가 없다).
// 경로는 배포 홈의 current 링크 기준이라, 링크만 바꾸고 reload 하면 새 릴리스가 뜬다.
// 웹(apps/web/dist)은 pm2 가 아니라 호스트 Caddy 가 current 링크에서 바로 서빙한다(deploy/task.gyuha.com.caddy).
const path = require("node:path");
const os = require("node:os");

const home = process.env.TASKUP_HOME || path.join(os.homedir(), "workspace", "task-up-production");
const current = path.join(home, "current");
const PATH = ["/opt/homebrew/bin", "/usr/local/bin", process.env.PATH || "/usr/bin:/bin"].join(":");

module.exports = {
  apps: [
    {
      name: "taskup-api",
      cwd: path.join(current, "apps", "api"),
      script: "dist/main.js",
      env: {
        NODE_ENV: "production",
        HOST: "127.0.0.1",
        PORT: "4310",
        // SQLite 파일과 업로드는 릴리스 밖에 둔다. 릴리스를 지워도 데이터는 남는다.
        DATA_DIR: path.join(home, "data"),
        COOKIE_SECURE: "true",
        // 가입을 막는다(사용자가 없을 때 첫 관리자 가입만 예외). 열려면 이 줄을 지우고 배포한다.
        ALLOW_SIGNUP: "false",
        PATH,
      },
    },
  ],
};
