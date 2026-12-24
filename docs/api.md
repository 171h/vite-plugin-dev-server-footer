# API 参考

本页列出 `vite-plugin-dev-server-footer` 的公开导出与类型。使用说明与示例见 [usage.md](./usage.md)。

## 导出总览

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

import type {
  DevServerFooterOptions,
  FooterContext,
  FooterEndpoint,
  FooterHotReload,
  FooterHotState,
  FooterLabels,
  FooterLocale,
  FooterOutput,
  FooterRenderOptions,
  FooterStatus,
} from 'vite-plugin-dev-server-footer'
```

| 导出 | 类型 | 说明 |
| --- | --- | --- |
| `devServerFooter`（默认导出同名） | `(options?: DevServerFooterOptions) => Plugin` | 创建 Vite 插件；自动处理 dev 与 preview |
| `buildFooterLines` | `(status: FooterStatus, options?: FooterRenderOptions) => string[]` | 纯函数，生成固定 5 行状态栏文本 |
| `resolveFooterLabels` | `(locale?: FooterLocale, overrides?: Partial<FooterLabels>) => FooterLabels` | 合并内置文案与覆盖项 |
| `enLabels` / `zhCNLabels` | `FooterLabels` | 内置英文 / 简体中文文案 |
| `displayWidth` | `(text: string) => number` | 终端显示宽度（CJK 全角 2 列，忽略 ANSI） |
| `FOOTER_HEIGHT` | `5` | 固定行数 |

## devServerFooter(options?)

返回 Vite `Plugin`。钩子行为：

| 钩子 | 行为 |
| --- | --- |
| `config(config, env)` | 当 `env.command === 'serve'` 且 `disableClearScreen !== false` 时返回 `{ clearScreen: false }`；构建阶段不返回配置 |
| `configureServer(server)` | 启动开发状态栏；监听 `httpServer` 的 `listening` / `close`、HMR 客户端连接/断开；监听 `resolvedUrls` 延迟同步 |
| `configurePreviewServer(server)` | 当 `preview !== false` 时启动预览状态栏，展示静态预览说明 |
| `hotUpdate(options)` | Vite 6+ 的更新统计；仅处理客户端环境（`this.environment.name === 'client'`） |
| `handleHotUpdate(context)` | Vite 5 的兼容更新统计；Vite 6+ 定义 `hotUpdate` 后不再调用 |

完整选项见 [usage.md#选项详解](./usage.md#选项详解)，类型定义如下：

```ts
export type FooterLocale = 'en' | 'zh-CN'

export interface DevServerFooterOptions {
  name?: string
  version?: string
  locale?: FooterLocale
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

## buildFooterLines(status, options?)

```ts
interface FooterEndpoint {
  label?: string
  url: string
}

type FooterHotState = 'starting' | 'ready' | 'connected' | 'unsupported'

interface FooterHotReload {
  state: FooterHotState
  engine: string
  clients?: number
  updates?: number
  lastFile?: string
  detail?: string
}

interface FooterStatus {
  title: string
  endpoints: FooterEndpoint[]
  hotReload: FooterHotReload
  info: string[]
  hint?: string
}

interface FooterRenderOptions {
  columns?: number
  color?: boolean
  labels?: FooterLabels
}
```

行为约定：

- 始终返回 5 行字符串；每行按 `columns`（默认 100，最小 20）计算显示宽度并截断。
- `color` 默认 `true`；设为 `false` 时不含任何 ANSI 转义序列。
- `labels` 默认 `enLabels`；可传 `zhCNLabels` 或自定义对象。
- `endpoints` 为空时地址行显示 `starting…`（黄色）；`hotReload.state === 'starting'` 时热更新行显示启动中。
- `unsupported` 状态显示 `detail ?? labels.staticPreview`。
- `lastFile` 与 `info` 中的控制字符/换行会被清理为空格，避免破坏固定行布局。
- 该函数不写终端、不读取进程状态，可用于任意自定义终端渲染。

## 文案与本地化

```ts
interface FooterLabels {
  addressLabel: string
  hotReloadLabel: string
  infoLabel: string
  starting: string
  ready: string
  connected: string
  waitingForClient: string
  clients: (count: number) => string
  updates: (count: number) => string
  lastFile: string
  networkLabel: string
  staticPreview: string
  devMode: string
  previewMode: string
  devHint: string
  previewHint: string
}
```

- `enLabels` 为默认英文文案；`zhCNLabels` 为简体中文文案。
- `resolveFooterLabels(locale = 'en', overrides = {})` 返回合并后的完整文案；显式传入 `undefined` 的字段不会覆盖默认值。
- 回调 `clients(count)` / `updates(count)` 的输出同样会被清理换行与控制字符。

## FooterContext

回调（`title`、`info`、`endpoints`、`ignoreUpdate`）接收当前服务器上下文：

```ts
interface FooterContext {
  command: 'dev' | 'preview'
  mode: string
  root: string
  base: string
  localUrls: string[]
  networkUrls: string[]
}
```

- 回调在每次重绘时调用，应保持快速、无副作用；不要在其中执行阻塞 I/O。
- `ignoreUpdate(file, context)` 的 `file` 是 Vite 提供的绝对路径；`localUrls` / `networkUrls` 为规范化后的地址（末尾 `/`）。

## FooterOutput

```ts
interface FooterOutput {
  isTTY?: boolean
  rows?: number
  columns?: number
  fd?: number
  bytesWritten?: number
  write(chunk: string): unknown
  on?(event: 'resize', listener: () => void): unknown
  off?(event: 'resize', listener: () => void): unknown
}
```

默认使用 `process.stdout`。仅当 `isTTY` 为真且未禁用（`CI`、`TERM=dumb`、`enabled: false`）时绘制；自定义流需要提供 `rows` / `columns` 以获得正确布局（缺省按 24 行 / 100 列处理）。

自定义流可以提供随写入递增的 `bytesWritten`，让插件在日志输出后恢复滚动区域。省略时仅按状态变更和 `resize` 事件刷新。可选的 `fd` 用于退出时同步写入清理序列。

## 覆盖插件名称

插件注册名为 `vite-plugin-dev-server-footer`；状态栏不使用该名称作为标题，标题由 `name` / `version` / `title` 控制。
