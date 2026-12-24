// 文件说明：公共类型定义：插件选项、终端状态、热更新信息、可本地化标签与自定义回调上下文。

export type FooterLocale = 'en' | 'zh-CN'

/** 状态栏固定文案；可通过 `locale` 选择内置语言，也可通过 `labels` 覆盖任意一项。 */
export interface FooterLabels {
  /** 地址行标签，例如“Local URL”。 */
  addressLabel: string
  /** 热更新行标签，例如“Hot reload”。 */
  hotReloadLabel: string
  /** 基本信息行标签，例如“Info”。 */
  infoLabel: string
  /** 服务启动中的状态文字。 */
  starting: string
  /** 热更新通道已就绪、尚无客户端时的状态文字。 */
  ready: string
  /** 已有客户端连接时的状态文字。 */
  connected: string
  /** 热更新通道已就绪但客户端尚未连接时的说明。 */
  waitingForClient: string
  /** 已连接客户端数量，例如 `2 clients`。 */
  clients: (count: number) => string
  /** 已发生的更新次数，例如 `3 updates`。 */
  updates: (count: number) => string
  /** 最近更新文件的前缀，例如 `last`。 */
  lastFile: string
  /** 额外展示 network 地址时的标签。 */
  networkLabel: string
  /** 预览模式不支持热更新时的说明。 */
  staticPreview: string
  /** 开发模式的标题后缀。 */
  devMode: string
  /** 预览模式的标题后缀。 */
  previewMode: string
  /** 开发模式底部提示。 */
  devHint: string
  /** 预览模式底部提示。 */
  previewHint: string
}

/** 额外展示的地址条目，可附带标签（例如 API、文档）。 */
export interface FooterEndpoint {
  label?: string
  url: string
}

/** 传给 `title`、`info`、`endpoints`、`ignoreUpdate` 等回调的当前服务器上下文。 */
export interface FooterContext {
  /** `dev` 表示 Vite 开发服务器，`preview` 表示 `vite preview`。 */
  command: 'dev' | 'preview'
  /** Vite 模式，例如 `development`、`production`。 */
  mode: string
  /** 项目根目录绝对路径。 */
  root: string
  /** Vite `base` 配置。 */
  base: string
  /** `server.resolvedUrls.local` 中的本地地址。 */
  localUrls: string[]
  /** `server.resolvedUrls.network` 中的网络地址。 */
  networkUrls: string[]
}

export type FooterHotState = 'starting' | 'ready' | 'connected' | 'unsupported'

/** 热更新行的数据模型。 */
export interface FooterHotReload {
  state: FooterHotState
  /** 热更新引擎名称，默认 `Vite HMR`。 */
  engine: string
  /** 当前已连接的客户端数量。 */
  clients?: number
  /** 本次服务器生命周期内的更新次数。 */
  updates?: number
  /** 最近一次更新涉及的相对文件路径。 */
  lastFile?: string
  /** 不支持热更新时的自定义说明。 */
  detail?: string
}

/** 渲染一行固定状态栏所需的完整数据。 */
export interface FooterStatus {
  title: string
  endpoints: FooterEndpoint[]
  hotReload: FooterHotReload
  info: string[]
  hint?: string
}

/** `buildFooterLines` 的渲染选项。 */
export interface FooterRenderOptions {
  /** 终端列数，默认 100。 */
  columns?: number
  /** 是否输出 ANSI 颜色，默认 true；为 false 时结果不包含任何转义序列。 */
  color?: boolean
  /** 状态栏文案；默认英文标签。 */
  labels?: FooterLabels
}

/** 可注入的最小终端输出接口，默认使用 `process.stdout`。 */
export interface FooterOutput {
  isTTY?: boolean
  rows?: number
  columns?: number
  /** 底层文件描述符；存在时用于 Ctrl+C / 进程退出时的同步清理，避免异步 TTY 写入来不及刷出。 */
  fd?: number
  /** 已写入的字节数；用于检测日志输出后是否需要恢复底部区域。 */
  bytesWritten?: number
  write: (chunk: string) => unknown
  on?: (event: 'resize', listener: () => void) => unknown
  off?: (event: 'resize', listener: () => void) => unknown
}

/** `devServerFooter()` 的选项。 */
export interface DevServerFooterOptions {
  /**
   * 标题中展示的项目名称；默认读取 Vite 项目根目录 `package.json` 的 `name`，读取失败时为 `Vite`。
   */
  name?: string
  /**
   * 标题中展示的版本号；默认读取 Vite 项目根目录 `package.json` 的 `version`。
   */
  version?: string
  /** 内置文案语言，默认 `en`。 */
  locale?: FooterLocale
  /** 覆盖内置标签中的任意一项；优先级高于 `locale`。 */
  labels?: Partial<FooterLabels>
  /** 完全自定义标题；字符串或根据上下文生成。 */
  title?: string | ((context: FooterContext) => string)
  /**
   * 追加到“基本信息”行的内容；默认已包含 `mode <mode>` 与（非根路径时的）`base <base>`。
   */
  info?: string[] | ((context: FooterContext) => string[])
  /**
   * 追加到“本地地址”行的额外 URL 条目，可带标签（例如 API 文档地址）。
   */
  endpoints?: FooterEndpoint[] | ((context: FooterContext) => FooterEndpoint[])
  /** 是否同时展示 `resolvedUrls.network` 中的网络地址，默认 false。 */
  includeNetworkUrls?: boolean
  /** 热更新引擎名称，默认 `Vite HMR`。 */
  hmrLabel?: string
  /** 覆盖开发模式的底部提示。 */
  hint?: string
  /** 覆盖预览模式的底部提示。 */
  previewHint?: string
  /** 是否为 `vite preview` 启用状态栏，默认 true。 */
  preview?: boolean
  /** 状态栏可见时替代 Vite CLI 启动横幅、地址与快捷键提示，默认 false。 */
  replaceViteOutput?: boolean
  /**
   * 是否自动关闭 Vite 清屏（`clearScreen: false`），默认 true。
   * 关闭清屏可避免 Vite 启动横幅和 HMR 日志擦除底部状态栏；设为 false 时由使用方自行处理。
   */
  disableClearScreen?: boolean
  /**
   * 自定义忽略规则：返回 true 的文件变更不计入更新次数。
   * 默认忽略 `node_modules` 与 `.git` 下的文件。
   */
  ignoreUpdate?: (file: string, context: FooterContext) => boolean
  /**
   * 显式覆盖 TTY 判定。默认仅当输出流为 TTY、未设置 `CI` 且 `TERM` 不是 `dumb` 时启用。
   */
  enabled?: boolean
  /** 显式覆盖颜色判定；默认启用颜色且未设置 `NO_COLOR`。 */
  color?: boolean
  /** 自定义输出流，默认 `process.stdout`；主要用于测试或嵌入式宿主。 */
  stdout?: FooterOutput
}
