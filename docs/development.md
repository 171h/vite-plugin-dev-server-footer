# 开发指南

本文档面向维护者与贡献者，说明本地开发、测试、架构与协作约定。发布步骤见 [releasing.md](./releasing.md)。

## 环境要求

- Node.js `>=22.18.0`，推荐使用 `.nvmrc` 指定的 `24`（CI 覆盖 Node 22 / 24）。
- pnpm `12.11.2`（`packageManager` 已固定；可用 Corepack 启用）。
- Git；在 Windows 或 macOS 上均可在原生终端运行测试。

```bash
node -v
pnpm -v
git --version
```

## 快速开始

```bash
pnpm install          # 安装依赖，并自动安装 commit-msg 校验钩子
pnpm lint             # ESLint
pnpm typecheck        # TypeScript 严格类型检查
pnpm test:run         # Vitest（单元 + 插件模拟 + 真实 Vite 集成）
pnpm build            # tsdown 输出 ESM + d.ts + source map 到 dist/
pnpm check:package    # publint + attw（esm-only profile）
```

可选命令：

| 命令 | 作用 |
| --- | --- |
| `pnpm dev` | tsdown watch 构建 |
| `pnpm playground` | 构建插件并启动 Vue 3 演练场，见 [playground/README.md](../playground/README.md) |
| `pnpm playground:build` | 构建插件与演练场的生产产物 |
| `pnpm playground:preview` | 构建并启动演练场的 `vite preview` |
| `pnpm test` | Vitest watch 模式 |
| `pnpm test:coverage` | 运行测试并生成覆盖率（`coverage/`，被忽略） |
| `pnpm lint:fix` | 自动修复 ESLint 问题 |
| `pnpm validate:commit-policy --ref HEAD` | 校验当前 HEAD 提交信息 |
| `pnpm release` / `pnpm release:github` | 交互式发布，见 [releasing.md](./releasing.md) |
| `pnpm publish:npm` | 将当前版本发布到 npm（不修改版本号） |

`prepare` 脚本会在当前包是 Git 仓库根目录时安装 `commit-msg` 钩子；钩子调用 `scripts/validate-commit-policy.mjs`，要求提交信息符合 Conventional Commits 且标题/正文包含中文。若已有自定义 `commit-msg` 钩子，脚本会跳过安装。

## 目录结构

```text
.
├─ src/
│  ├─ index.ts          # 公共导出入口
│  ├─ plugin.ts         # Vite 插件：钩子、状态机、生命周期、Vite 版本适配
│  ├─ footer.ts         # 纯渲染、宽度计算、固定底部区域与滚动区域
│  ├─ labels.ts         # 内置 en / zh-CN 文案与合并
│  ├─ types.ts          # 公共类型
│  ├─ test-helpers.ts   # 伪 TTY、伪服务器、临时项目夹具、等待工具（仅测试）
│  ├─ labels.test.ts    # 中英文文案与局部覆盖
│  ├─ footer.test.ts    # 渲染、宽度、生命周期、TTY/CI/NO_COLOR
│  ├─ plugin.test.ts    # 钩子、dev/preview、HMR、重启接管、禁用场景
│  └─ integration.test.ts # 真实 Vite 开发/预览服务器集成测试
├─ scripts/
│  ├─ compat-check.mjs          # 针对指定 Vite 版本的兼容性验证脚本（CI 使用）
│  ├─ publish.mjs               # 本地 npm 发布
│  ├─ release.mjs               # 本地完整发布
│  ├─ release-github.mjs        # GitHub Actions 发布入口
│  ├─ release-lib.mjs           # 发布共享逻辑
│  ├─ extract-release-notes.mjs # 从 CHANGELOG 提取 Release 正文
│  ├─ install-git-hooks.mjs     # 安装 commit-msg 钩子
│  └─ validate-commit-policy.mjs
├─ playground/           # Vue 3 演练场（pnpm workspace 子包，不随 npm 包发布）
│  ├─ src/               # 示例页面、交互计数器与可编辑的演示文案
│  ├─ vite.config.ts     # 使用本地 vite-plugin-dev-server-footer
│  └─ README.md          # 启动方式与观察项
├─ docs/                # 使用、API、开发、发布文档
├─ .github/workflows/   # ci.yml（Node/Vite 矩阵）与 release.yml
├─ dist/                # 构建产物（被忽略，发布时生成）
├─ CHANGELOG.md         # 由发布脚本维护
├─ CONTRIBUTING.md
├─ SECURITY.md
└─ README.md
```

## 架构与实现

### 模块职责

- **`src/types.ts`**：只定义类型，不包含运行时逻辑。
- **`src/labels.ts`**：`enLabels`、`zhCNLabels`、`resolveFooterLabels()`；函数字段允许消费者完全定制动态文案。
- **`src/footer.ts`**：
  - `buildFooterLines()` 纯渲染，固定 5 行；不读取 `process`、不写终端。
  - `displayWidth()` 与内部 `truncateAnsi()` 按显示宽度（CJK 宽字符 2 列）截断，ANSI 序列不参与宽度且截断时补 `RESET`。
  - `sanitizeText()` 把换行与控制字符替换为空格，避免外部文案破坏行布局。
  - `createTerminalFooter()` 管理滚动区域、光标、resize、暂停/恢复与清理。
- **`src/plugin.ts`**：`devServerFooter()` 创建 Vite 插件；维护每个服务器的运行时状态、事件生命周期与 Vite 版本差异。
- **`src/index.ts`**：只做导出，保持 API 表面清晰。

### 状态栏几何

固定 5 行（`FOOTER_HEIGHT`）：

```text
行 1 .. (rows - 5)      日志滚动区域（DECSTBM: CSI 1;rows-5 r）
行 (rows - 4) .. rows   状态栏 5 行
光标停在 rows - 5       新日志从滚动区域底部写入并向上滚动
```

以 24 行终端为例，滚动区域为 `CSI 1;19 r`，状态栏占第 20–24 行，日志光标停在第 19 行。退出时先用 `CSI r` 恢复滚动范围，再移到第 20 行行首，用 `CSI J` 擦除到屏幕末尾并显示光标。这样 shell 提示符会出现在原状态栏首行。调整窗口时则恢复日志光标，继续接收输出。

`createTerminalFooter()` 的状态：

- `running`：已调用 `start()` 且启用；`active`：当前确实绘制了区域。
- 启动时若行数不足（`rows < 10`），保持 `running` 但不绘制；resize 到足够行数后自动绘制。
- 缩小到不足 10 行时清理并暂停；重新放大后重建。
- `stop()` 清理区域、恢复滚动范围并移除 resize 监听；重复调用安全。传入 `stop(true)` 时使用 `fd` 同步写出清理序列，供信号与 `exit` 路径在进程结束前刷出。
- 只在状态文本变化时重绘，避免无意义写入。

### 事件与生命周期

开发服务器（`configureServer`）：

1. 读取项目 `package.json`（`name` / `version`），初始化状态；立即绘制“启动中”。
2. 监听 `httpServer` 的 `listening` → 读取 `resolvedUrls.local` / `network`，进入 `ready`；监听 `close` → `dispose()`。
3. 在 `listening` 后 0 / 50 / 200ms 再次同步地址，兼容预览服务器延迟填充 `resolvedUrls`。
4. HMR 客户端连接/断开更新 `clients`；`hotUpdate` / `handleHotUpdate` 更新 `updates` 与 `lastFile`。
5. 注册 `exit` 与终止信号（`SIGINT`、`SIGTERM`、`SIGHUP`，Windows 还包含 `SIGBREAK`）兜底清理：`dispose()` 移除所有监听、定时器、退出回调并恢复滚动区域；`disposeImmediately()` 通过 `fd` 同步写出清理序列。信号处理器清理后若已无其它监听者，会重新触发该信号以恢复默认终止行为，不会吞掉 Ctrl+C。
6. 同一 `stdout` 上新建状态栏时，先 `dispose()` 旧控制器；旧服务器关闭不会清除新状态栏（`WeakMap<FooterOutput, Controller>` 管理当前活动实例）。

预览服务器（`configurePreviewServer`）：

- `preview: false` 时直接跳过。
- 状态固定为 `unsupported`，显示 `staticPreview`；地址延迟同步；不绑定 HMR 事件。

### Vite 版本适配

| 能力 | Vite 5 | Vite 6 | Vite 7 / 8 |
| --- | --- | --- | --- |
| 客户端连接事件 | `server.ws.on('connection')` + socket `close` | 同 Vite 5（`server.hot` 的 `connection` 不是逐客户端事件） | `server.hot.on('vite:client:connect' / 'vite:client:disconnect')` |
| 更新钩子 | `handleHotUpdate` | `hotUpdate` | `hotUpdate` |
| 地址与预览 | `resolvedUrls` + `configurePreviewServer` | 同左 | 同左 |

实现通过运行时 `import { version } from 'vite'` 判断主版本，仅用于选择客户端统计通道；更新钩子同时实现 `hotUpdate` 与 `handleHotUpdate`，Vite 6+ 会优先调用 `hotUpdate`，Vite 5 调用 `handleHotUpdate`。

`config` 钩子只在 `env.command === 'serve'` 且 `disableClearScreen !== false` 时返回 `{ clearScreen: false }`，避免 Vite 清屏擦除状态栏。

### 测试策略

- **`src/labels.test.ts`（3 个用例）**：内置文案、局部覆盖、显式 `undefined` 不覆盖默认值。
- **`src/footer.test.ts`（13 个用例）**：纯文本渲染（英文/中文/启动/就绪/连接/预览/额外地址/宽度截断/控制字符）、`displayWidth`、固定区域几何、resize 暂停恢复、非 TTY / CI / NO_COLOR。
- **`src/plugin.test.ts`（9 个用例）**：`config` 钩子、dev 完整生命周期（启动→监听→连接→更新→忽略规则→断开→关闭恢复）、自定义回调、默认 package 元数据、`ws` 回退与 `handleHotUpdate`、重启接管、非 TTY/CI/NO_COLOR、预览地址延迟同步与 `preview: false`。
- **`src/integration.test.ts`（2 个用例）**：真实 `createServer` 与 `preview`，验证实际地址、真实 `hotUpdate` 更新统计、关闭后恢复序列。
- **`scripts/compat-check.mjs` + CI `vite-compat`**：在临时目录安装 Vite 5.4.21 / 6.4.6 / 7.3.8 / 8.4.4，验证地址、HMR 更新、WebSocket 客户端连接/断开计数、关闭恢复与预览状态栏。

测试通过 `stdout` 注入伪 TTY，不依赖真实终端；真实终端渲染行为（光标、滚动区域）建议在 Windows Terminal、VS Code 终端或常见 Unix 终端中手动确认。

### 本地复现 Vite 兼容性矩阵

```bash
pnpm build
workdir="$(mktemp -d)"
pnpm pack --pack-destination "$workdir"
mkdir "$workdir/run" && cd "$workdir/run"
printf '%s\n' '{"name":"compat-run","private":true,"type":"module"}' > package.json
# pnpm 12 默认阻止未批准的依赖构建脚本；esbuild 需要执行 postinstall。
printf '%s\n' 'packages:' '  - .' 'allowBuilds:' '  esbuild: true' > pnpm-workspace.yaml
pnpm add "vite@5.4.21" ../vite-plugin-dev-server-footer-*.tgz
cp "$OLDPWD/scripts/compat-check.mjs" .
node compat-check.mjs
```

把 `vite@5.4.21` 换成 `6.4.6`、`7.3.8`、`8.4.4` 即可验证其它主版本（需要 Node 提供全局 `WebSocket` 才能检查客户端计数；无全局 `WebSocket` 时脚本会跳过该子项）。

## 编码与依赖约定

- **ESM-only**：`package.json` 为 `"type": "module"`，构建只输出 ESM 与 `.d.ts`。不引入 CJS 双构建，避免双包复杂度；CJS 消费者使用动态 `import()`。
- **零运行时依赖**：`vite` 是 peerDependency，不参与打包；不要新增 `dependencies`，除非有无法在插件内安全实现的必要能力，并在 PR 中说明体积与兼容性影响。
- **peer 范围**：`^5.0.0 || ^6.0.0 || ^7.0.0 || ^8.0.0`。调整范围时必须同步 `ci.yml` 的兼容矩阵、README、本文档与 `compat-check.mjs`。
- **严格 TypeScript**：`strict`、`noUncheckedIndexedAccess`、`exactOptionalPropertyTypes`、`verbatimModuleSyntax`；避免 `any` 与无理由的类型断言；公共 API 类型需有 JSDoc 中文说明。
- **文件注释**：每个源码/脚本文件顶部写中文文件级注释，说明最终行为、约束与原因；不保留调试输出、死代码或注释掉的旧代码。
- **样式**：遵循 `@antfu/eslint-config`；2 空格缩进、单引号、无分号。
- **依赖管理**：所有依赖固定在 `pnpm-lock.yaml`；`devDependencies` 保持在必要范围；Dependabot 按月提交依赖更新 PR；升级 Vite 或 TypeScript 大版本时需跑完整门禁与兼容矩阵。
- **Node 目标**：`tsdown` 目标 `node22`；发布包要求 Node.js `>=22.18.0`（与 Vite 8、Vitest 5、tsdown 0.23 等开发工具链的要求对齐）。`scripts/compat-check.mjs` 中全局 `WebSocket` 已做存在性判断。

## 修改流程

1. 从最新 `main` 创建分支，例如 `feat/custom-endpoints`、`fix/ascii-width`。
2. 修改源码并为行为变化补充/更新测试；公共 API 或行为变化同步更新 `README.md`、`docs/`。
3. 本地运行完整门禁：`pnpm lint && pnpm typecheck && pnpm test:run && pnpm build && pnpm check:package`。
4. 涉及 Vite 事件/地址/生命周期时，额外运行至少一个旧主版本的 compat 校验或等待 CI 矩阵。
5. 按独立任务提交，提交信息遵循 Conventional Commits 且使用中文，例如：

   ```text
   feat: 支持自定义标题与热更新引擎名称
   fix: 修正缩小终端时状态栏残留
   test: 覆盖预览服务器延迟地址同步
   docs: 补充 Vite 兼容性与发布流程
   ```

   允许的 type：`feat`、`fix`、`perf`、`refactor`、`docs`、`test`、`ci`、`chore`。提交前钩子会校验格式与中文要求；可用 `pnpm validate:commit-policy --ref HEAD` 复核。

6. 推送分支并创建 PR，按 `.github/PULL_REQUEST_TEMPLATE.md` 填写变更说明与验证结果；不要提交 `dist/`、`node_modules/`、`coverage/`、日志或任何本地环境配置。

## 文档维护

- `README.md`：面向使用者的安装、快速开始、配置摘要、兼容性与排障。
- `docs/usage.md`：完整场景示例与行为说明。
- `docs/api.md`：导出与类型参考。
- `docs/development.md`：本文档。
- `docs/releasing.md`：版本、发布、CI 与回滚流程。
- `CHANGELOG.md`：由发布脚本生成，不要手动修改历史条目顺序。

文档中的代码示例需要与实现保持一致；修改选项、导出、默认值或兼容范围时请同步更新对应文档。

## 安全与公共仓库边界

- 不要在仓库、示例、测试夹具或文档中加入任何真实令牌、密码、私钥、内部域名、私有仓库代码或本地绝对路径（测试使用 `os.tmpdir()`）。
- 示例中的 `localhost`、`my-app` 等均为通用占位；不要从私有业务仓库复制配置。
- 发现安全问题请按 [SECURITY.md](https://github.com/171h/vite-plugin-dev-server-footer/blob/main/SECURITY.md) 私密报告。
