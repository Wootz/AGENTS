#!/usr/bin/env bash
# 建立 Angular 專案：版本解析、ng new、套件安裝、設定檔、開發規則與 README。功能頁不在這裡產生。
set -euo pipefail

usage() {
  cat <<'U'
用法：在 repo 根目錄執行 scaffold.sh --name <kebab-case> --title <顯示名稱> --ui <material|cdk> --openapi <網址或檔案>
                                    [--dir <目錄>] [--auth]

  --name     package.json 的名稱，例如 order-portal
  --title    瀏覽器標題，例如「訂單平台」
  --ui       material：Angular Material，Tailwind 只管版面；cdk：CDK＋Tailwind 自刻元件
  --openapi  後端 OpenAPI 文件，例如 http://localhost:5151/openapi/v1.json；網址的 origin 同時作為開發環境的 API 位址
  --dir      輸出目錄，相對於目前目錄，預設 frontend；必須不存在或是空的
  --auth     加入 cookie JWT 的 interceptor、換發與路由守衛（只適用於 0-dotnet-project-setup 的後端）

開發規則寫到目前目錄的 docs/agents/angular-rules.md；已存在時不覆寫。
U
}
die() { echo "錯誤：$*" >&2; exit 1; }
step() { echo; echo "==> $*"; }

NAME='' TITLE='' UI='' OPENAPI='' DIR=frontend AUTH=0
while (($#)); do
  case $1 in
    --name) NAME=${2-}; shift 2 ;;
    --title) TITLE=${2-}; shift 2 ;;
    --ui) UI=${2-}; shift 2 ;;
    --openapi) OPENAPI=${2-}; shift 2 ;;
    --dir) DIR=${2-}; shift 2 ;;
    --auth) AUTH=1; shift ;;
    -h | --help) usage; exit ;;
    *) usage >&2; die "不認得的參數 $1" ;;
  esac
done
[[ $NAME =~ ^[a-z][a-z0-9]*(-[a-z0-9]+)*$ ]] || die '--name 必須是 kebab-case'
[[ -n $TITLE && -n $OPENAPI ]] || die '缺少 --title 或 --openapi'
[[ $UI == material || $UI == cdk ]] || die '--ui 必須是 material 或 cdk'
[[ ! -e $DIR || -z $(ls -A "$DIR") ]] || die "$DIR 不是空目錄"
command -v node >/dev/null || die '找不到 node，請先安裝（建議用 fnm）'
command -v pnpm >/dev/null || die '找不到 pnpm，請先安裝：https://pnpm.io/installation'

SKILL=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
ASSETS=$SKILL/assets
WORKSPACE=$PWD
[[ $WORKSPACE != "$SKILL"* ]] || die '請在專案的 repo 根目錄執行，不是技能目錄'
export NG_CLI_ANALYTICS=false
export pnpm_config_minimum_release_age=10080 # 7 天；ng new 之後改由 pnpm-workspace.yaml 設定

step '檢查 Node.js 是否為最新 LTS'
LTS=$(node -e "fetch('https://nodejs.org/dist/index.json').then(r => r.json())
  .then(v => console.log(v.find(x => x.lts).version.slice(1).split('.')[0]))")
[[ $(node -p 'process.versions.node.split(".")[0]') == "$LTS" ]] ||
  die "目前是 Node.js $(node -v)，請改用最新 LTS：fnm install $LTS && fnm use $LTS"
echo "Node.js $(node -v)"

FINISHED=0
trap '((FINISHED)) || echo "建立未完成：排除上面的錯誤後，刪除 $DIR 再重新執行。" >&2' EXIT

step '以最新穩定版 Angular CLI 建立專案（發布滿 7 天）'
pnpm dlx @angular/cli@latest new "$NAME" --directory "$DIR" --package-manager pnpm \
  --style tailwind --routing --ssr=false --ai-config none \
  --skip-git --skip-install --defaults
cd "$DIR"
MAJOR=$(node -p "require('./package.json').dependencies['@angular/core'].match(/\d+/)[0]")
((MAJOR >= 22)) || die "Angular $MAJOR 太舊：Signal Forms 與預設 OnPush 需要 22 以上"
grep -q '"vitest"' package.json && ! grep -q '"zone.js"' package.json ||
  die 'ng new 的預設值已改變：預期使用 Vitest 且沒有 zone.js'

step '套用設定檔'
{
  printf '# 新版本發布滿 7 天才安裝，降低供應鏈攻擊風險\nminimumReleaseAge: 10080\n'
  cat pnpm-workspace.yaml 2>/dev/null || true
} >pnpm-workspace.yaml.new
mv pnpm-workspace.yaml.new pnpm-workspace.yaml
echo "$LTS" >.node-version
rm -rf README.md .vscode src/app/app.html src/app/app.css src/app/app.spec.ts

LAYERS=(common "$UI")
((AUTH)) && LAYERS+=(auth)
for layer in "${LAYERS[@]}"; do cp -R "$ASSETS/$layer/." .; done

cp "$ASSETS/README-frontend.md" README.md
UI=$UI AUTH=$AUTH NAME=$NAME TITLE=$TITLE OPENAPI=$OPENAPI FRONTEND=$DIR LTS=$LTS node <<'JS'
const fs = require('node:fs');
const { UI, AUTH, NAME, TITLE, OPENAPI, FRONTEND, LTS } = process.env;
const edit = (path, change) => fs.writeFileSync(path, change(fs.readFileSync(path, 'utf8')));
const editJson = (path, change) =>
  edit(path, (text) => {
    const json = JSON.parse(text);
    change(json);
    return JSON.stringify(json, null, 2) + '\n';
  });

// 行尾有 @material、@cdk、@auth 標記的行：選用時去掉標記，未選用時刪除整行
const enabled = { material: UI === 'material', cdk: UI === 'cdk', auth: AUTH === '1' };
const applyMarks = (text) =>
  text
    .split('\n')
    .flatMap((line) => {
      const mark = line.match(/ (?:\/\/ @(\w+)|<!-- @(\w+) -->)$/);
      if (!mark) return [line];
      return enabled[mark[1] ?? mark[2]] ? [line.slice(0, mark.index)] : [];
    })
    .join('\n');
edit('src/app/app.config.ts', applyMarks);

edit('README.md', (text) =>
  applyMarks(text)
    .replaceAll('__FRONTEND__', () => FRONTEND)
    .replaceAll('__NODE__', () => LTS)
    .replaceAll('__OPENAPI__', () => OPENAPI),
);

const isUrl = /^https?:/.test(OPENAPI);
const inString = (value) => value.replace(/[\\']/g, '\\$&');
const html = { '&': '&amp;', '<': '&lt;', '>': '&gt;' };
edit('src/index.html', (t) => t.replace('__APP_TITLE__', () => TITLE.replace(/[&<>]/g, (c) => html[c])));
edit('openapi-ts.config.ts', (t) => t.replace('__OPENAPI_URL__', () => inString(OPENAPI)));
edit('src/environments/environment.development.ts', (t) =>
  t.replace('__API_ORIGIN__', () => (isUrl ? new URL(OPENAPI).origin : 'http://localhost:5000')),
);
if (enabled.auth) {
  edit('src/app/core/auth/auth-session.ts', (t) => t.replace('__PROJECT_NAME__', NAME));
}

editJson('package.json', (pkg) => {
  pkg.scripts = {
    start: 'ng serve',
    build: 'ng build',
    test: 'ng test',
    lint: 'eslint . && prettier --check .',
    format: 'prettier --write .',
    'api:types': 'openapi-ts',
  };
});
editJson('angular.json', (workspace) => {
  const { build } = workspace.projects[NAME].architect;
  if (enabled.material) {
    build.options.styles = [
      'node_modules/@material-symbols/font-400/outlined.css',
      'src/material-theme.scss',
      'src/styles.css',
    ];
  }
  build.configurations.development.fileReplacements = [
    {
      replace: 'src/environments/environment.ts',
      with: 'src/environments/environment.development.ts',
    },
  ];
});
JS

step '安裝套件'
unset pnpm_config_minimum_release_age
if [[ $UI == material ]]; then
  pnpm add "@angular/material@^$MAJOR" "@angular/cdk@^$MAJOR" @material-symbols/font-400
else
  pnpm add "@angular/cdk@^$MAJOR"
fi
# eslint 的主版本以 angular-eslint 支援的最高版本為準
ESLINT=$(pnpm view "angular-eslint@^$MAJOR" peerDependencies.eslint --json |
  node -p "Math.max(...require('fs').readFileSync(0, 'utf8').match(/\^\d+/g).map((v) => +v.slice(1)))")
pnpm add -D "angular-eslint@^$MAJOR" "eslint@^$ESLINT" "@eslint/js@^$ESLINT" typescript-eslint
pnpm add -D --save-exact @hey-api/openapi-ts # 仍為 0.x，次版本可能不相容
pnpm format >/dev/null
if grep -rnE '__[A-Z_]+__' src openapi-ts.config.ts README.md; then die '仍有未替換的佔位字'; fi

step '寫入開發規則'
RULES=$WORKSPACE/docs/agents/angular-rules.md
if [[ -e $RULES ]]; then
  echo "$RULES 已存在，沒有覆寫；請自行比對 $SKILL/references/"
else
  mkdir -p "$(dirname "$RULES")"
  {
    cat "$SKILL/references/angular-rules.md"
    echo
    cat "$SKILL/references/ui-$UI.md"
    if ((AUTH)); then
      echo
      cat "$SKILL/references/auth-cookie-jwt.md"
    fi
  } >"$RULES"
  echo "$RULES"
fi

FINISHED=1
step '完成'
echo "Angular $MAJOR 專案建立於 $PWD"
[[ $OPENAPI =~ ^https?: ]] ||
  echo "開發環境的 API 位址暫定為 http://localhost:5000，請改成實際位址：src/environments/environment.development.ts"
