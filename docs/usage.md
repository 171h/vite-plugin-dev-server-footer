# 使用指南

本文档覆盖 `vite-plugin-dev-server-footer` 的配置项、自定义渲染、常见场景与行为边界。初次使用请先阅读 [README](../README.md) 的“快速开始”。

## 目录

- [接入现有 Vite 项目](#接入现有-vite-项目)
- [状态行与状态机](#状态行与状态机)
- [选项详解](#选项详解)
- [FooterLabels](#footerlabels)
- [常见场景示例](#常见场景示例)
- [直接使用 buildFooterLines](#直接使用-buildfooterlines)
- [行为矩阵与边界](#行为矩阵与边界)
- [排查清单](#排查清单)

## 接入现有 Vite 项目

1. 安装开发依赖：`pnpm add -D vite-plugin-dev-server-footer`。
2. 在 `vite.config.ts` 的 `plugins` 中加入 `devServerFooter()`：

   ```ts
   import { defineConfig } from 'vite'
   import devServerFooter from 'vite-plugin-dev-server-footer'

   export default defineConfig({
     plugins: [devServerFooter()],
   })
   ```

3. 在交互式终端运行 `pnpm dev` 或 `pnpm preview`。默认标题读取根目录 `package.json` 的 `name` / `version`。
4. 如项目使用自定义 Vite 模式（如 `vite --mode staging`），无需额外配置；状态栏“基本信息”会显示实际的 `mode`。
5. CI 或非 TTY 环境不会输出状态栏，不需要在测试中 mock 终端；集成测试可通过 `enabled: true` + 自定义 `stdout` 验证。

> 插件只做 serve/preview 阶段的终端展示：`config` 钩子仅在 `command === 'serve'` 时返回 `clearScreen: false`；不会修改生产构建配置或产物。

## 状态行与状态机

状态栏始终为 5 行：

```text
  <title>
  ➜ <addressLabel>:  <endpoints>
  ➜ <hotReloadLabel>:    <hot reload state>
  ➜ <infoLabel>:  <info>
  <hint>
```

### 开发服务器热更新状态

| 阶段 | 状态栏文本（英文 / 中文） | 触发条件 |
| --- | --- | --- |
| 启动中 | `○ Vite HMR starting…` / `○ Vite HMR 正在启动…` | `configureServer` 已执行，尚未收到 `listening` |
| 就绪 | `● Vite HMR ready · waiting for client · 0 updates` / `● Vite HMR 已就绪 · 等待页面连接 · 更新 0 次` | 收到 `listening`、尚无客户端 |
| 已连接 | `● Vite HMR connected · 1 client · 2 updates · last src/App.vue` / `● Vite HMR 已连接 · 1 个页面 · 更新 2 次 · 最近 src/App.vue` | 至少一个 HMR 客户端连接 |
| 断开后 | 回到 `ready`，保留更新次数与最近文件 | 最后客户端断开 |

### 预览服务器

`vite preview` 从启动起即显示 `local preview`，热更新行固定为 `— static preview, no hot reload`（中文：`— 静态预览，无热更新`）。预览地址来自 `resolvedUrls.local`；Vite 在 `listening` 之后才填充该值，因此插件会先使用配置端口作为回退地址，再在 0 / 50 / 200ms 后同步实际地址。

### 更新统计规则

- Vite 6+：通过 `hotUpdate` 钩子统计客户端环境更新；`this.environment.name !== 'client'` 的更新不计入。
- Vite 5：通过兼容钩子 `handleHotUpdate` 统计。
- 客户端连接：Vite 7+ 使用 `server.hot` 的 `vite:client:connect` / `vite:client:disconnect`；Vite 5/6 使用 `server.ws` 的 `connection` / socket `close`。
- 默认忽略路径中包含 `node_modules` 或 `.git` 的文件；可用 `ignoreUpdate` 覆盖规则。
- 最近文件显示为相对 Vite `root` 的路径；根目录外的文件只显示文件名。
- 更新次数为本次服务器生命周期内的累计值，不持久化。

## 选项详解

`DevServerFooterOptions` 全部字段：

| 选项 | 类型 | 默认 | 说明 |
| --- | --- | --- | --- |
| `name` | `string` | 根 `package.json` 的 `name`，否则 `Vite` | 标题中的项目名；可设为中文或产品展示名 |
| `version` | `string` | 根 `package.json` 的 `version` | 标题中的版本号；设为 `''` 可不显示 |
| `locale` | `'en' \| 'zh-CN'` | `'en'` | 内置文案语言 |
| `labels` | `Partial<FooterLabels>` | — | 覆盖任意内置文案；优先级高于 `locale` |
| `title` | `string \| (context) => string` | `${name} ${version} · ${mode}` | 覆盖第一行；context 见下 |
| `info` | `string[] \| (context) => string[]` | `[]` | 追加到“基本信息”行（默认仍包含 `mode` 与必要的 `base`） |
| `endpoints` | `FooterEndpoint[] \| (context) => FooterEndpoint[]` | `[]` | 追加到“本地地址”行；每个元素 `{ label?: string, url: string }` |
| `includeNetworkUrls` | `boolean` | `false` | 追加 `resolvedUrls.network`，以 `networkLabel` 标记 |
| `hmrLabel` | `string` | `'Vite HMR'` | 热更新引擎名称 |
| `hint` | `string` | 内置开发提示 | 覆盖开发模式底部提示 |
| `previewHint` | `string` | 内置预览提示 | 覆盖预览模式底部提示 |
| `preview` | `boolean` | `true` | 设为 `false` 完全关闭 `vite preview` 状态栏 |
| `replaceViteOutput` | `boolean` | `false` | 状态栏可见时替代 Vite CLI 首次打印的启动横幅、地址列表和快捷键提示 |
| `disableClearScreen` | `boolean` | `true` | 自动在 serve 阶段设置 `clearScreen: false`；设为 `false` 时保持 Vite 原有行为 |
| `ignoreUpdate` | `(file, context) => boolean` | 忽略 `node_modules`、`.git` | 返回 `true` 时不计数；`file` 为绝对路径 |
| `enabled` | `boolean` | 自动 | 显式启用/禁用；默认 `stdout.isTTY && !CI && TERM !== 'dumb'` |
| `color` | `boolean` | 自动 | 显式控制颜色；默认 `enabled && !NO_COLOR` |
| `stdout` | `FooterOutput` | `process.stdout` | 自定义输出流（测试或嵌入宿主） |

`FooterContext`：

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

回调会在每次重绘时调用（连接、断开、更新、地址同步等），应保持纯函数、快速且不抛出异常；可以安全读取上下文中的当前地址与模式。标题与信息中的换行/控制字符会被替换为空格，并按照终端宽度截断。

## FooterLabels

`labels` 可覆盖以下任意字段（`Partial<FooterLabels>`）；内置值见 `enLabels` / `zhCNLabels`，也可用 `resolveFooterLabels(locale, overrides)` 合并。

| 字段 | 英文默认 | 中文默认 | 用途 |
| --- | --- | --- | --- |
| `addressLabel` | `Local URL` | `本地地址` | 地址行标签 |
| `hotReloadLabel` | `Hot reload` | `热更新` | 热更新行标签 |
| `infoLabel` | `Info` | `基本信息` | 信息行标签 |
| `starting` | `starting…` | `正在启动…` | 启动中状态 |
| `ready` | `ready` | `已就绪` | 就绪状态 |
| `connected` | `connected` | `已连接` | 已连接状态 |
| `waitingForClient` | `waiting for client` | `等待页面连接` | 就绪但无客户端 |
| `clients(count)` | `${count} client(s)` | `${count} 个页面` | 客户端数量 |
| `updates(count)` | `${count} update(s)` | `更新 ${count} 次` | 更新次数 |
| `lastFile` | `last` | `最近` | 最近文件前缀 |
| `networkLabel` | `Network` | `网络` | 网络地址标签 |
| `staticPreview` | `static preview, no hot reload` | `静态预览，无热更新` | 预览说明 |
| `devMode` | `local dev` | `本地开发` | 开发标题后缀 |
| `previewMode` | `local preview` | `本地预览` | 预览标题后缀 |
| `devHint` | `Press Ctrl+C to stop · Save a file to trigger hot reload` | `按 Ctrl+C 停止 · 保存源码后自动热更新` | 开发提示 |
| `previewHint` | `Press Ctrl+C to stop · Static preview has no hot reload` | `按 Ctrl+C 停止 · 静态预览，无热更新` | 预览提示 |

## 常见场景示例

### 中文界面 + 自定义文案

```ts
devServerFooter({
  locale: 'zh-CN',
  name: '我的应用',
  labels: {
    addressLabel: '访问地址',
    clients: count => `${count} 个浏览器`,
    devHint: '按 Ctrl+C 停止 · 保存文件自动刷新',
  },
})
```

### 追加 API / 文档地址与动态信息

```ts
devServerFooter({
  locale: 'zh-CN',
  endpoints: context => [
    { label: 'API', url: `http://localhost:3001/api` },
    { label: '文档', url: 'http://localhost:3001/docs' },
    { label: '当前页面', url: context.localUrls[0] ?? 'http://localhost:5173/' },
  ],
  info: context => [
    `环境 ${context.mode}`,
    `base ${context.base}`,
  ],
})
```

### 展示局域网地址

```ts
devServerFooter({
  includeNetworkUrls: true,
  // 默认地址行：http://localhost:5173/ · Network http://192.168.1.10:5173/
})
```

### 自定义标题、HMR 名称与提示

```ts
devServerFooter({
  title: context => `My Console ${context.mode === 'development' ? 'Dev' : context.mode}`,
  hmrLabel: 'Vite HMR (client)',
  hint: 'Ctrl+C to stop · HMR enabled',
  previewHint: 'Ctrl+C to stop · Built assets preview',
})
```

### 忽略额外文件或目录

```ts
devServerFooter({
  // 默认已忽略 node_modules / .git；这里额外忽略 docs 与生成的类型文件
  ignoreUpdate: file => /(?:^|[/\\])(?:docs|\.cache)[/\\]/.test(file) || file.endsWith('.d.ts'),
})
```

`ignoreUpdate` 返回 `true` 时，本次 `hotUpdate`/`handleHotUpdate` 不计入更新次数，也不更新最近文件。

### 按环境启用或关闭

```ts
devServerFooter({
  // 例如仅在需要时通过环境变量开启；注意不要覆盖 TTY/CI 安全判定
  enabled: process.env.DEV_FOOTER === '1',
})
```

不传 `enabled` 时，非 TTY、`CI`、`TERM=dumb` 自动禁用。

### 避免启动信息重复

```ts
devServerFooter({
  replaceViteOutput: true,
  includeNetworkUrls: true, // 需要在状态栏中同时显示局域网地址时开启
})
```

该设置适用于开发和预览模式，保留警告、错误、HMR 日志及快捷键功能。插件只识别 Vite 标准启动文案。状态栏未启用或终端太小时，Vite 照常输出。仅有网络地址时，首个网络地址作为主地址显示。未列入状态栏或因宽度不足被截断的地址仍由 Vite 完整打印。在开发模式下输入 `u` 并回车可重新打印完整地址。

### 关闭预览或清屏行为

```ts
devServerFooter({
  preview: false, // vite preview 不显示状态栏
})
```

或保留 Vite 清屏（不推荐，状态栏可能被清屏擦除）：

```ts
devServerFooter({
  disableClearScreen: false,
})
```

### 在自定义宿主 / 测试中注入 stdout

```ts
import { defineConfig } from 'vite'
import devServerFooter from 'vite-plugin-dev-server-footer'

const chunks: string[] = []
const fakeTTY = {
  isTTY: true,
  rows: 24,
  columns: 120,
  write(chunk: string) { chunks.push(chunk); return true },
  on() {},
  off() {},
}

export default defineConfig({
  plugins: [
    devServerFooter({
      stdout: fakeTTY,
      enabled: true,
      color: false,
    }),
  ],
})
```

## 直接使用 buildFooterLines

`buildFooterLines(status, options?)` 是无副作用的纯函数，返回固定 5 行字符串数组（每行已按终端显示宽度截断）。适合自定义渲染器、测试或把相同样式复用到其他 CLI。

```ts
import { buildFooterLines, zhCNLabels } from 'vite-plugin-dev-server-footer'

const lines = buildFooterLines({
  title: 'My App 1.0.0 · 本地开发',
  endpoints: [
    { url: 'http://localhost:5173/' },
    { label: 'API', url: 'http://localhost:5173/api' },
  ],
  hotReload: {
    state: 'connected',
    engine: 'Vite HMR',
    clients: 1,
    updates: 2,
    lastFile: 'src/App.vue',
  },
  info: ['环境 development', 'API http://localhost:5173/api'],
  hint: zhCNLabels.devHint,
}, {
  columns: process.stdout.columns ?? 100,
  color: true,
  labels: zhCNLabels,
})

process.stdout.write(`${lines.join('\n')}\n`)
```

- `color: false` 时返回值不包含任何 SGR 颜色序列。
- `columns` 小于 20 时按 20 处理；每行按显示宽度截断（CJK 全角字符按 2 列），超出部分以 `…` 结尾。
- `state: 'unsupported'` 用于静态预览等不支持热更新的场景；`detail` 可覆盖说明文字。
- `clients` 为 `0` 且状态为 `ready` 时显示 `waitingForClient`；省略 `clients` 则不显示连接数量。
- 如需固定区域与光标恢复，使用插件内部使用的 `createTerminalFooter`（不对外导出）或自行基于 `buildFooterLines` 实现终端控制。

## 行为矩阵与边界

| 环境 | 状态栏 | 颜色 | 控制序列 |
| --- | --- | --- | --- |
| 交互式 TTY、非 CI、`TERM != dumb`、未设 `NO_COLOR` | 显示 | 彩色 | 滚动区域 + 光标保存/恢复 |
| 交互式 TTY、`NO_COLOR` | 显示 | 无色 | 滚动区域 + 光标保存/恢复 |
| CI / `TERM=dumb` / 非 TTY / 重定向 | 不显示 | — | 不写入任何内容 |
| 不足 10 行或 21 列 | 暂停 | — | 恢复到足够尺寸后自动绘制 |
| `preview: false` | 预览不显示 | — | 不写入 |
| `enabled: false` | 不显示 | — | 不写入 |
| `vite build` | 不生效 | — | 无 |

补充：

- 状态栏固定占用最后 5 行；滚动区域为 `1..(rows - 5)`。日志不会覆盖状态栏首行。
- `resize` 会先清理旧位置，再按新尺寸重建。绘制时保留末列，避免右下角自动换行。
- 插件每 200 毫秒检查一次标准输出和同一进程的交互式标准错误。有新输出时恢复滚动区域并重画缓存的状态栏，空闲时不重复写入。手动翻看终端历史时，终端自行控制显示内容，回到最新输出后才能看到实时状态栏。
- 服务器关闭、Ctrl+C 等终止信号、`process` 的 `exit` 事件或 Vite 重启时清除状态栏并恢复滚动区域；同一输出流后启动的状态栏会接管，旧服务器关闭不会清除新状态栏。
- 插件会监听 `SIGINT`、`SIGTERM`、`SIGHUP`（Windows 还包含 `SIGBREAK`）：收到信号时先同步清除状态栏并移除自身监听；若没有其它处理器，再按默认行为重新触发该信号，保持 Ctrl+C 的中断退出语义。若存在其它处理器，则由它们继续决定进程是否退出。
- `stdout.isTTY` 为 `undefined`（某些自定义流）按非 TTY 处理。

## 排查清单

1. **终端是否 TTY？** 用 `node -e "console.log(process.stdout.isTTY)"` 确认；管道、日志重定向、CI 并非 TTY。
2. **环境变量？** 检查 `CI`、`TERM=dumb`、`NO_COLOR`。
3. **`clearScreen` 是否被其它配置覆盖？** 若在别处设置了 `clearScreen: true` 或自定义 logger 调用清屏，状态栏可能在启动横幅或首次更新时被擦除。
4. **终端尺寸是否足够？** 小于 10 行或 21 列时暂停绘制，增大窗口后会自动恢复。
5. **预览被禁用？** 检查 `preview: false` 与 `configurePreviewServer` 是否被其它插件包装/替换。
6. **Vite 版本是否在支持范围？** 见 README 的“兼容性”。
7. **HMR 计数**：确认修改的是被 Vite 加载的源码；`ignoreUpdate` 或默认忽略规则可能跳过文件；检查 Vite 自身是否输出了 `hmr update` 日志。
8. **状态栏与其它终端 UI 冲突**：某些全屏终端 UI 会独占滚动区域；请停用其它类似插件后重试。
