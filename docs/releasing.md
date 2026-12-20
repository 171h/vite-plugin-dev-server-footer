# 发布与版本管理

本文档说明 `vite-plugin-dev-server-footer` 的语义化版本策略、本地发布、GitHub Actions 发布与回滚流程。仓库使用自定义发布脚本（无需额外发布依赖），所有发布链路共享 `scripts/release-lib.mjs`。

## 版本策略

- 使用 [Semantic Versioning](https://semver.org/lang/zh-CN/)：`MAJOR.MINOR.PATCH[-prerelease][+build]`，tag 格式为 `vX.Y.Z`（例如 `v0.2.0`、`v0.2.0-beta.1`）。
- `0.y.z` 阶段（当前）：
  - 不兼容的公共 API/行为变更：递增 `y`（`0.2.0` → `0.3.0`），必要时直接发布 `1.0.0`；
  - 向后兼容的新功能：递增 `y`（`0.1.0` → `0.2.0`）；
  - 向后兼容的修复、性能、文档与内部调整：递增 `z`（`0.1.0` → `0.1.1`）。
- `1.0.0` 之后遵循标准 SemVer：破坏性变更递增 major、功能递增 minor、修复递增 patch。
- 预发布使用 `-beta.N` / `-next.N` 等标识，并通过 `--tag next` 发布，不计入 `latest`。
- 破坏性变更必须在 PR 描述、CHANGELOG 与 Release 说明中明确标注迁移方式。
- 每次发布对应一个 `v*` tag 与一段 `CHANGELOG.md` 记录；CHANGELOG 由发布脚本根据 Conventional Commits 生成，不要手工调整历史条目顺序。

## 发布前检查

1. 在最新 `main` 上执行 `git status --short`，确认工作区干净并与 `origin/main` 同步。
2. CI 全绿（Node 22/24 测试与 Vite 5/6/7/8 兼容矩阵）。
3. 本地执行完整门禁：

   ```bash
   pnpm install --frozen-lockfile
   pnpm lint
   pnpm typecheck
   pnpm test:run
   pnpm build
   pnpm check:package
   ```

4. 检查 `README.md`、`docs/` 与实际实现是否一致；确认没有把 `dist/`、覆盖率、日志或任何敏感信息纳入提交。
5. 如需本地验证发布包内容：`pnpm pack --pack-destination dist` 后解压检查 `dist`、`README.md`、`LICENSE`、`CHANGELOG.md` 与 `package.json`。

## 本地发布到 npm

### 只发布当前版本（不改版本号）

适用于版本号、CHANGELOG 已就绪、只需把当前 `package.json` 版本上传的场景：

```bash
# 首次发布前登录 npmjs（默认发布到 https://registry.npmjs.org）
npm login --registry https://registry.npmjs.org

# 检查登录/版本存在性并执行 lint、typecheck、test:run、build、check:package，确认后发布
pnpm publish:npm

# 预演：执行全部检查并在本地打包，但不真正上传
pnpm publish:npm --dry-run

# 发布预发布版本到 next dist-tag
pnpm publish:npm --tag next

# 跳过发布前检查（不推荐）
pnpm publish:npm --skip-checks
```

`publish:npm` 的行为：

- 默认发布到 `https://registry.npmjs.org`，不受本机 npm 镜像源影响；可用 `--registry <url>` 或环境变量 `NPM_REGISTRY` 覆盖。
- 发布前检查 npm 上是否已存在同一版本，避免重复发布；`--force` 可跳过该检查（不建议覆盖已发布版本）。
- 非 dry-run 时检查当前 npm 登录状态。
- 默认执行 `lint`、`typecheck`、`test:run`、`build`、`check:package`。
- `--tag`、`--otp`、`--provenance`、`--access` 等参数会转发给 `npm publish`。
- 不修改版本号、不生成 CHANGELOG、不创建 commit/tag；完整流程请使用 `pnpm release`。
- 脚本统一调用 `npm publish`，登录检查与实际上传使用同一套 npm 凭据（`~/.npmrc`）。

也可以在已登录时直接使用：

```bash
npm publish --access public --registry https://registry.npmjs.org
```

原生 `npm publish` 会通过 `prepublishOnly` 自动构建（`pnpm run build`），但不会自动执行 lint/测试/版本存在性检查。

### 认证与 401 / 404 排查

pnpm 12 把登录凭据保存在 pnpm 自己的全局配置中，与 npm 的 `~/.npmrc` 是两份独立的数据。若 pnpm 中残留了过期凭据，`pnpm whoami` 会返回 401，`pnpm publish` 也会以未认证身份上传；npm 对未认证或无权发布的新包名返回的是具有误导性的 `404 Not Found`，而不是 403。

- 本仓库的 `publish:npm` 与 `release` 已直接使用 `npm publish`。先用 `npm whoami --registry https://registry.npmjs.org` 检查登录状态；未登录或已过期时执行 `npm login --registry https://registry.npmjs.org`。
- 如果直接执行 `pnpm whoami` / `pnpm publish` 返回 401/404，但 npm 的登录正常，先执行 `pnpm logout --registry https://registry.npmjs.org` 清除 pnpm 独立保存的旧登录，再重试。
- `404 Not Found` 也可能是 npm 账号或 token 没有发布权限：首次发布新包时，Granular Access Token 的 Packages and scopes 需要选择 All Packages（或包含该包的可创建 scope），权限选择 Read and write，并按需开启 bypass 2FA。
- 返回 `EOTP` 或提示需要一次性密码时，需在交互式终端完成浏览器验证，或使用开启 bypass 2FA 的 token；`pnpm publish:npm` 可追加 `--otp <code>` 转发给 npm。

### 完整本地发布流程

```bash
pnpm release              # 交互式输入目标版本
pnpm release 0.2.0        # 直接指定版本
RELEASE_VERSION=0.2.0 pnpm release
```

`pnpm release` 会交互式展示版本、提交区间与 CHANGELOG 预览，确认后依次执行：

1. 更新 `package.json` 的 `version` 与 `CHANGELOG.md` 顶部区块；
2. 执行 `lint`、`typecheck`、`test:run`、`build`、`check:package` 与 `pnpm pack --pack-destination dist`（设置 `RELEASE_SKIP_BUILD=1` 可跳过，不推荐）；
3. `git commit -m "chore(release): 发布 vX.Y.Z"`（仅提交 `package.json` 与 `CHANGELOG.md`）并创建本地 tag；
4. 单独询问是否立即执行 `npm publish --access public --registry https://registry.npmjs.org`；
5. 单独询问是否推送提交与 tag 到 `origin`。

- 测试/构建/打包失败时，版本号与 CHANGELOG 会回滚到修改前。
- 可设置 `RELEASE_YES=1` 跳过确认（仅用于可信自动化环境）。
- 若本地已发布 npm 后再推送 tag，GitHub Actions 会检测到版本已存在并跳过重复 publish，仅创建 GitHub Release。

## GitHub Actions 发布（推荐）

```bash
pnpm release:github              # 交互式更新版本号/CHANGELOG/commit/tag，并可选推送
pnpm release:github 0.2.0        # 指定版本
```

`pnpm release:github` 与本地发布共用 `release-lib.mjs`，但不执行本地构建与 npm 发布，只负责：

1. 更新 `package.json` 与 `CHANGELOG.md`；
2. 提交 `chore(release): 发布 vX.Y.Z` 并创建 `vX.Y.Z` tag；
3. 可选择推送提交与 tag 到 `origin`。

推送 tag 后触发 `.github/workflows/release.yml`：

1. 在 `ubuntu-latest` 安装依赖并运行 `lint`、`typecheck`、`test:run`、`build`、`check:package`；
2. 检查 npm 上是否已存在该版本，已存在则跳过 publish；
3. 否则执行 `npm publish --access public --provenance --registry https://registry.npmjs.org`（`NODE_AUTH_TOKEN` 来自仓库 secret `NPM_TOKEN`；`prepublishOnly` 会再次构建并清理 `dist`）；
4. 发布完成后执行 `pnpm pack --pack-destination dist` 生成 GitHub Release 使用的 tarball；
5. 用 `scripts/extract-release-notes.mjs` 从 `CHANGELOG.md` 提取当前版本区块，创建 GitHub Release，并上传 tarball；
6. tag 名称包含 `-`（如 `v0.2.0-beta.1`）时标记为 prerelease。

### 首次配置检查清单

- 在 GitHub 创建公开仓库 `171h/vite-plugin-dev-server-footer`（或同时更新 `package.json` 的 `repository` / `homepage` / `bugs` 与 `scripts/release-lib.mjs` 中的 `REPO_BUILTIN`）。
- 在 npm 上确认包名可用并拥有发布权限；npm 账号需开启 2FA（发布时使用带 publish 权限的自动化 token 或按提示提交 OTP）。
- 在 GitHub 仓库的 `Settings → Secrets and variables → Actions` 添加 `NPM_TOKEN`：使用 Granular Access Token，至少拥有目标包的 Read and write 权限（首次发布新包需覆盖 All Packages 或可创建该包的 scope），并按需开启 bypass 2FA。该 token 只保存在 GitHub Secrets 中，不写入仓库或文档。
- 仓库公开是 npm provenance 生效的前提；workflow 已声明 `id-token: write` 并使用 `--provenance`。
- 保护 `main` 分支，要求 CI 通过；tag 只能由维护者通过发布脚本创建。
- `workflow_dispatch` 仅用于对已存在的 `v*` tag 重新执行发布；手动触发时请在 GitHub 页面选择对应 tag。

## 发布后核验

```bash
npm view vite-plugin-dev-server-footer version dist-tags time --json
npm view vite-plugin-dev-server-footer@<version> dist.tarball
```

- 查看 GitHub Actions `Release` 运行是否成功，以及 GitHub Release 是否包含 tarball 与发布说明。
- 在临时项目做一次真实安装验证：

  ```bash
  workdir="$(mktemp -d)" && cd "$workdir"
  printf '%s\n' '{"name":"smoke","private":true,"type":"module"}' > package.json
  pnpm add -D vite@8 vite-plugin-dev-server-footer@<version>
  # 使用 README 的 vite.config.ts 示例启动一个最小项目，确认底部状态栏显示正常
  ```

- 确认 `CHANGELOG.md` 顶部版本、tag、`package.json` 版本与 npm 一致。

## 回滚、撤销与修复

- **不要覆盖已发布版本**：npm 不允许同一版本重新发布；如发现缺陷，发布新的 patch 版本（例如 `0.2.1`）。
- **撤销安装引导**：使用 `npm deprecate vite-plugin-dev-server-footer@<version> "原因，请升级到 <新版本>"` 标记问题版本；这会提示新安装用户。
- **紧急撤包**：仅在发布内容包含敏感信息或严重不可用时，按 npm 政策使用 `npm unpublish`（通常限发布后 72 小时内，且可能影响依赖该版本的锁文件）；撤包后应在 CHANGELOG / GitHub Release 说明并发布修复版本。
- **dist-tag 回退**：如 `latest` 指向了错误版本，可执行 `npm dist-tag add vite-plugin-dev-server-footer@<正确版本> latest`。
- **GitHub Release**：修改或删除草稿/Release 不会撤销 npm 发布；如已发布 npm，应以 npm 状态为准并优先发布新版本。
- **tag 处理**：不要强制移动或覆盖已发布的公开 tag；若 tag 仅本地错误且尚未推送，可删除本地 tag 后重新执行发布脚本。

## 提交与 CHANGELOG 规则

发布脚本只会把以下类型的提交纳入 CHANGELOG：`feat`、`fix`、`perf`、`refactor`、`docs`、`test`、`ci`、`chore`。

- 提交标题必须是 Conventional Commits 格式，subject 包含中文（由 `commit-msg` 钩子强制），例如 `feat: 支持自定义标题与热更新引擎名称`。
- `chore(release): 发布 vX.Y.Z`、Merge、Revert 提交不会写入 CHANGELOG。
- 提交正文/PR 描述应说明原因、影响范围与兼容性；破坏性变更需明确标注。
- CHANGELOG 区块格式由 `release-lib.mjs` 的 `renderChangelogBlock` 生成，例如：

  ```md
  ## v0.2.0 - 2026-12-20

  ### ✨ 新增

  - 支持通过 `endpoints` 追加 API 与文档地址 (abc1234)
  ```

## 环境变量速查

| 变量 | 用途 |
| --- | --- |
| `NPM_REGISTRY` | 覆盖 `publish:npm` 的默认 registry |
| `RELEASE_VERSION` | 预设 `release` / `release:github` 的目标版本 |
| `RELEASE_YES=1` | 跳过发布脚本的交互确认 |
| `RELEASE_SKIP_BUILD=1` | 本地 `release` 跳过测试/构建/打包（不推荐） |

| GitHub Secret | 用途 |
| --- | --- |
| `NPM_TOKEN` | Release workflow 发布到 npm 的凭证（仅存于仓库 Secrets） |
