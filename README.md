# vite-plugin-dev-server-footer

[![npm version](https://img.shields.io/npm/v/vite-plugin-dev-server-footer.svg)](https://www.npmjs.com/package/vite-plugin-dev-server-footer)
[![CI](https://github.com/171h/vite-plugin-dev-server-footer/actions/workflows/ci.yml/badge.svg)](https://github.com/171h/vite-plugin-dev-server-footer/actions/workflows/ci.yml)
[![License: MITNC-1.0](https://img.shields.io/badge/License-MITNC--1.0-red.svg)](./LICENSE)

为 Vite 开发服务器与预览服务器提供 Nuxt 风格的**终端底部固定状态栏**：日志继续在上方滚动，最后 5 行始终显示当前开发地址、基本信息与代码热更新状态。

```text
  my-app 1.2.3 · local dev
  ➜ Local URL:  http://localhost:5173/
  ➜ Hot reload:    ● Vite HMR connected · 1 client · 2 updates · last src/App.vue
  ➜ Info:  mode development · API http://localhost:5173/api
  Press Ctrl+C to stop · Save a file to trigger hot reload
```

切换为中文界面（`locale: 'zh-CN'`）后：

```text
  我的应用 1.2.3 · 本地开发
  ➜ 本地地址:  http://localhost:5173/
  ➜ 热更新:    ● Vite HMR 已连接 · 1 个页面 · 更新 2 次 · 最近 src/App.vue
  ➜ 基本信息:  mode development · API http://localhost:5173/api
  按 Ctrl+C 停止 · 保存源码后自动热更新
```

## 特性

- **固定底部 5 行**：使用 ANSI 滚动区域把状态栏固定在终端最底部，Vite 日志、HMR 日志与报错在上方正常滚动。
- **真实开发地址**：读取 `server.resolvedUrls` 中的实际本地地址，端口顺延、随机端口（`port: 0`）以及 `vite preview` 都能正确展示。
- **代码热更新信息**：展示 HMR 引擎就绪/已连接状态、已连接客户端数、本次启动后的更新次数与最近更新文件，并忽略 `node_modules`、`.git` 等无关变更。
- **开发与预览都支持**：`vite preview` 自动展示预览地址与“静态预览，无热更新”。
- **可定制、可本地化**：内置英文与简体中文；可覆盖任意文案、标题、基本信息、额外地址（API、文档等）、提示与忽略规则。
- **安全的终端行为**：仅在交互式 TTY、非 CI 且 `TERM` 不是 `dumb` 时启用；支持 `NO_COLOR`；非 TTY/重定向不写入任何控制序列；终端过小自动暂停，resize、Ctrl+C 中断与退出时正确恢复滚动区域。
- **广泛兼容**：Vite 5、6、7、8 全部支持（见[兼容性](#兼容性)）；Node.js `>=22.18.0`；ESM-only，无运行时依赖。
- **不改变构建产物**：只影响本地 serve/preview 阶段的终端输出，不进入浏览器或生产构建。

## 安装

```bash
pnpm add -D vite-plugin-dev-server-footer
# 或
npm i -D vite-plugin-dev-server-footer
# 或
yarn add -D vite-plugin-dev-server-footer
```

## 快速开始

```ts
// vite.config.ts
import { defineConfig } from 'vite'
import devServerFooter from 'vite-plugin-dev-server-footer'

export default defineConfig({
  plugins: [
    devServerFooter(),
  ],
})
```

然后运行 `pnpm dev` 或 `pnpm preview` 即可。插件会自动读取 Vite 项目根目录 `package.json` 的 `name` 与 `version` 作为标题，例如 `my-app 1.2.3 · local dev`。

> 插件会通过 `config` 钩子自动把 `clearScreen` 设为 `false`，避免 Vite 启动横幅或 HMR 日志清屏时擦除状态栏。如果你的项目必须保留清屏行为，请设置 `disableClearScreen: false`（此时状态栏可能被 Vite 清屏擦除）。

也可以使用命名导出：

```ts
import { devServerFooter } from 'vite-plugin-dev-server-footer'

export default defineConfig({
  plugins: [devServerFooter({ locale: 'zh-CN', replaceViteOutput: true })],
})
```

设置 `replaceViteOutput: true` 后，状态栏可见时会替代 Vite CLI 的启动横幅、地址列表与快捷键提示。警告、报错和 HMR 日志照常显示。在开发模式下可输入 `u` 并回车，再次查看完整地址。

## 输出说明

| 行 | 内容 |
| --- | --- |
| 1 | 标题：项目名、版本与模式（`local dev` / `local preview`，或中文文案） |
| 2 | 本地地址：来自 `server.resolvedUrls.local`，绿色加粗；可追加带标签的额外地址与网络地址 |
| 3 | 热更新：`Vite HMR starting…` → `ready`（等待客户端）→ `connected`（等客户端数）→ 更新次数与最近文件；预览模式显示 `static preview, no hot reload` |
| 4 | 基本信息：默认包含 `mode <mode>`（`base` 非 `/` 时还包含 `base <base>`），可追加自定义 `info` |
| 5 | 操作提示：默认提示按 Ctrl+C 停止；可通过 `hint` / `previewHint` 覆盖 |

热更新状态在客户端连接、源码变更和客户端断开时实时刷新。有日志输出时，插件会恢复滚动区域并重绘状态栏，空闲时不会重复写入。预览模式固定为“静态预览，无热更新”。

## 配置

```ts
export interface DevServerFooterOptions {
  name?: string
  version?: string
  locale?: 'en' | 'zh-CN'
  labels?: Partial<FooterLabels>
  title?: string | ((context: FooterContext) => string)
  info?: string[] | ((context: FooterContext) => string[])
  endpoints?: FooterEndpoint[] | ((context: FooterContext) => FooterEndpoint[])
  includeNetworkUrls?: boolean
  hmrLabel?: string
  hint?: string
  previewHint?: string
  preview?: boolean
  replaceViteOutput?: boolean
  disableClearScreen?: boolean
  ignoreUpdate?: (file: string, context: FooterContext) => boolean
  enabled?: boolean
  color?: boolean
  stdout?: FooterOutput
}
```

| 选项 | 默认值 | 说明 |
| --- | --- | --- |
| `name` | 根 `package.json` 的 `name`，否则 `Vite` | 标题中展示的项目名称 |
| `version` | 根 `package.json` 的 `version` | 标题中展示的版本号 |
| `locale` | `'en'` | 内置文案语言：`'en'` 或 `'zh-CN'` |
| `labels` | `undefined` | 逐项覆盖内置文案，优先级高于 `locale`；字段见 [FooterLabels](./docs/usage.md#footerlabels) |
| `title` | 自动生成 | 字符串或 `(context) => string`，完全自定义标题行 |
| `info` | `[]`（另有默认 `mode`/`base`） | 追加到“基本信息”行；字符串数组或 `(context) => string[]` |
| `endpoints` | `[]` | 追加到地址行的额外 URL 条目：`{ label?: string, url: string }[]` 或回调 |
| `includeNetworkUrls` | `false` | 是否把 `resolvedUrls.network` 以 `Network <url>` 形式追加到地址行 |
| `hmrLabel` | `'Vite HMR'` | 热更新引擎名称，例如可改为 `'Vite HMR (client)'` |
| `hint` | 内置英文/中文开发提示 | 覆盖开发模式底部提示 |
| `previewHint` | 内置英文/中文预览提示 | 覆盖预览模式底部提示 |
| `preview` | `true` | 是否在 `vite preview` 中启用状态栏 |
| `replaceViteOutput` | `false` | 状态栏可见时替代 Vite CLI 启动信息，支持开发和预览模式 |
| `disableClearScreen` | `true` | 是否自动设置 `clearScreen: false`；设为 `false` 时保持 Vite 原有清屏行为 |
| `ignoreUpdate` | 忽略 `node_modules`、`.git` | 返回 `true` 的文件变更不计入更新次数；参数为文件绝对路径与当前上下文 |
| `enabled` | 自动判定 | 覆盖启用条件；默认仅当 `stdout.isTTY`、未设置 `CI` 且 `TERM !== 'dumb'` 时启用 |
| `color` | 自动判定 | 覆盖颜色；默认启用颜色且未设置 `NO_COLOR` |
| `stdout` | `process.stdout` | 自定义输出流，用于嵌入宿主或测试 |

`FooterContext` 包含 `command`（`'dev'` / `'preview'`）、`mode`、`root`、`base`、`localUrls`、`networkUrls`，供 `title` / `info` / `endpoints` / `ignoreUpdate` 使用。

### 常用示例

**中文界面并追加 API 文档地址：**

```ts
import { defineConfig } from 'vite'
import devServerFooter from 'vite-plugin-dev-server-footer'

export default defineConfig({
  plugins: [
    devServerFooter({
      locale: 'zh-CN',
      name: '我的应用',
      endpoints: [
        { label: 'API', url: 'http://localhost:3001/api' },
        { label: '文档', url: 'http://localhost:3001/docs' },
      ],
      info: ['环境 development'],
    }),
  ],
})
```

**按上下文动态生成信息，并展示局域网地址：**

```ts
devServerFooter({
  includeNetworkUrls: true,
  endpoints: context => [
    { label: 'API', url: `${context.localUrls[0] ?? 'http://localhost:5173'}api` },
  ],
  info: context => [`command ${context.command}`, `root ${context.root}`],
})
```

**自定义标题与热更新引擎名称：**

```ts
devServerFooter({
  title: context => `My Console · ${context.mode}`,
  hmrLabel: 'Vite HMR (client)',
})
```

更多示例（预览定制、禁用/按环境启用、忽略规则、自定义 `buildFooterLines` 等）见 [docs/usage.md](./docs/usage.md)。

## 兼容性

| 项目 | 支持范围 |
| --- | --- |
| Vite | `^5.0.0 || ^6.0.0 || ^7.0.0 || ^8.0.0`（CI 覆盖 5.4 / 6.4 / 7.3 / 8.4） |
| Node.js | `>=22.18.0`（CI 覆盖 22 / 24） |
| 包格式 | ESM-only；`import` 使用；CommonJS 请使用动态 `import()` |
| 运行时依赖 | 无（`vite` 为 peerDependency） |

说明：

- Vite 7+ 通过 `server.hot` 的 `vite:client:connect` / `vite:client:disconnect` 统计客户端。
- Vite 5/6 通过 `server.ws` 的 `connection` / socket `close` 统计客户端；Vite 5 的更新通过兼容钩子 `handleHotUpdate` 统计。
- 开发/预览地址均来自实际 `resolvedUrls`；预览地址在 `listening` 后延迟同步。

## 工作方式

1. 插件在 `configureServer` / `configurePreviewServer` 中创建状态栏控制器；`config` 钩子在 serve 阶段设置 `clearScreen: false`。
2. 监听 `httpServer` 的 `listening` 与 `close` 事件，读取 `server.resolvedUrls`；若预览服务器尚未填充地址，会在 0 / 50 / 200ms 后重新同步实际地址。
3. 开发服务器通过 Vite 的 HMR 通道统计客户端连接与更新；更新文件为相对项目根目录的路径。
4. 终端底部固定占用 5 行：滚动区域为 `1..(rows - 5)`，状态栏绘制在 `(rows - 4)..rows`；光标停在滚动区域底行，日志向上滚动且不会覆盖状态栏。
5. 关闭服务器、按 Ctrl+C 中断、进程退出或调用 `stop()` 时清除状态栏并恢复默认滚动区域；中断处理会先同步写出清理序列，再恢复默认的终止行为，不会吞掉 Ctrl+C；Vite 重启时新状态栏接管同一输出流，旧服务器关闭不会清除新状态栏。

更多实现细节见 [docs/development.md](./docs/development.md)。

## 注意事项与故障排查

- **没有显示状态栏**：确认在至少 10 行、21 列的交互式终端中运行，且没有设置 `CI`、`TERM=dumb`。重定向输出时默认禁用状态栏。
- **向上翻看历史**：固定区域只作用于当前输出画面。终端回滚历史时可能暂时看不到状态栏，回到最新输出即可查看。
- **状态栏被清屏**：确认没有在其它插件或自定义 logger 中强制清屏，也不要设置 `disableClearScreen: false` 后又期待状态栏保留。部分第三方终端 UI 插件可能与固定区域冲突，请单独排查。
- **`STDOUT` 被重定向**：非 TTY 下不会输出任何控制序列，也不会显示状态栏；这是为了避免污染日志。
- **旧 Windows 控制台显示乱码**：请使用 Windows Terminal、VS Code 集成终端、PowerShell 7+ 或启用 VT 处理的现代终端；不支持 ANSI 滚动区域的旧版 `conhost` 可能出现控制字符。
- **HMR 更新次数不增加**：只有 Vite 监听到客户端环境更新时才会增加；`node_modules`、`.git` 及 `ignoreUpdate` 返回 `true` 的文件会被忽略；修改未接入模块图的文件也可能不触发 `hotUpdate`。
- **Windows / 换行**：状态栏文本会清理换行与控制字符并按 CJK 显示宽度截断，避免破坏固定 5 行布局。
- **一个输出流一个状态栏**：同一 `stdout` 上同时运行多个 Vite 服务器时，后启动者会接管状态栏；可在自定义宿主中为每个服务器传入独立 `stdout`。

## API

```ts
import devServerFooter, {
  buildFooterLines,
  devServerFooter as createFooterPlugin,
  displayWidth,
  enLabels,
  FOOTER_HEIGHT,
  resolveFooterLabels,
  zhCNLabels,
} from 'vite-plugin-dev-server-footer'
```

| 导出 | 说明 |
| --- | --- |
| `devServerFooter(options?)`（默认导出同名） | 创建 Vite 插件；支持 `vite` 与 `vite preview` |
| `buildFooterLines(status, options?)` | 根据 `FooterStatus` 生成固定 5 行文本；可独立用于自定义终端渲染与测试 |
| `resolveFooterLabels(locale?, overrides?)` | 合并内置文案与自定义标签 |
| `enLabels` / `zhCNLabels` | 内置英文 / 简体中文文案 |
| `displayWidth(text)` | 计算含 CJK 与 ANSI 文本的终端显示宽度 |
| `FOOTER_HEIGHT` | 固定状态栏行数（`5`） |

完整类型与低层 API 见 [docs/usage.md](./docs/usage.md) 与 [docs/api.md](./docs/api.md)。

## 开发

要求 Node.js `>=22.18.0`（推荐使用 `.nvmrc` 指定的 24）与 pnpm `12.11.2`。

```bash
pnpm install
pnpm lint
pnpm typecheck
pnpm test:run
pnpm build
pnpm check:package
```

- 演练场：`pnpm playground` 会先构建插件，再启动 [`playground/`](./playground/README.md) 中的 Vue 3 + Vite 示例；可以观察底部状态栏、HMR 更新统计、窗口缩放与 Ctrl+C 清理。
- 开发指南：[docs/development.md](./docs/development.md)
- 发布与版本管理：[docs/releasing.md](./docs/releasing.md)
- 贡献指南：[CONTRIBUTING.md](https://github.com/171h/vite-plugin-dev-server-footer/blob/main/CONTRIBUTING.md)
- 变更日志：[CHANGELOG.md](./CHANGELOG.md)
- 安全问题报告：[SECURITY.md](https://github.com/171h/vite-plugin-dev-server-footer/blob/main/SECURITY.md)

## License

[MIT + NO CLAUDE License (MITNC-1.0)](./LICENSE) © 2026 171h

本仓库采用 [MITNC-1.0](https://github.com/the-shop/mitnc) 协议，许可证全文见 [LICENSE](./LICENSE)。
