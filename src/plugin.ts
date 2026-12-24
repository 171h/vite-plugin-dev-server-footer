// 文件说明：Vite 插件实现：读取 dev/preview 服务器实际地址，跟踪 HMR 连接与更新，并驱动固定底部状态栏生命周期。

import type { Logger, Plugin } from 'vite'
import type {
  DevServerFooterOptions,
  FooterContext,
  FooterEndpoint,
  FooterHotReload,
  FooterLabels,
  FooterOutput,
  FooterStatus,
} from './types'
import { readFileSync } from 'node:fs'
import { constants as osConstants } from 'node:os'
import path from 'node:path'
import process from 'node:process'
import { stripVTControlCharacters } from 'node:util'
import { version as viteVersion } from 'vite'
import { buildFooterLines, createTerminalFooter } from './footer'
import { resolveFooterLabels } from './labels'

const PLUGIN_NAME = 'vite-plugin-dev-server-footer'
const DEFAULT_DEV_PORT = 5173
const DEFAULT_PREVIEW_PORT = 4173
const URL_SYNC_DELAYS = [0, 50, 200] as const
const VITE_MAJOR = Number.parseInt(viteVersion.split('.')[0] ?? '0', 10)
const TERMINATION_SIGNALS: NodeJS.Signals[] = process.platform === 'win32'
  ? [
      'SIGINT',
      'SIGTERM',
      'SIGHUP',
      'SIGBREAK',
    ]
  : [
      'SIGINT',
      'SIGTERM',
      'SIGHUP',
    ]

interface ResolvedUrlsLike {
  local?: string[]
  network?: string[]
}

interface HttpServerLike {
  listening?: boolean
  once: (event: string, listener: (...args: unknown[]) => void) => unknown
  off?: (event: string, listener: (...args: unknown[]) => void) => unknown
}

interface HotChannelLike {
  on?: (event: string, listener: (...args: unknown[]) => void) => unknown
  off?: (event: string, listener: (...args: unknown[]) => void) => unknown
}

interface SocketLike {
  once?: (event: 'close', listener: () => void) => unknown
}

interface ServerLike {
  config: {
    root: string
    mode: string
    base: string
    server?: { port?: number }
    preview?: { port?: number }
    logger?: Logger
  }
  resolvedUrls?: ResolvedUrlsLike | null
  httpServer?: HttpServerLike | null
  hot?: HotChannelLike
  /** Vite 5 的 HMR WebSocket 服务器；Vite 6+ 使用 `hot`。 */
  ws?: HotChannelLike
}

interface RuntimeState {
  phase: 'starting' | 'ready'
  mode: string
  root: string
  base: string
  localUrls: string[]
  networkUrls: string[]
  clients: number
  updates: number
  lastFile: string
}

interface Controller {
  dispose: () => void
  disposeImmediately: () => void
  recordUpdate: (file: string) => void
}

interface ProjectMeta {
  name: string
  version: string
}

// 同一输出流上只允许一个活动状态栏：Vite 重启时新服务器先接管，旧服务器关闭时不再清除新状态栏。
const activeFooters = new WeakMap<FooterOutput, Controller>()

function isInteractive(output: FooterOutput, env: NodeJS.ProcessEnv): boolean {
  return Boolean(output.isTTY) && !env.CI && env.TERM !== 'dumb'
}

function normalizeUrl(url: string): string {
  const trimmed = url.trim()
  if (!trimmed)
    return ''
  return trimmed.endsWith('/')
    ? trimmed
    : `${trimmed}/`
}

function normalizeUrls(urls: string[] | undefined): string[] {
  if (!urls)
    return []
  return urls.map(normalizeUrl).filter(Boolean)
}

function readProjectMeta(root: string): ProjectMeta {
  try {
    const parsed: unknown = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'))
    if (parsed && typeof parsed === 'object') {
      const record = parsed as { name?: unknown, version?: unknown }
      return {
        name: typeof record.name === 'string'
          ? record.name
          : '',
        version: typeof record.version === 'string'
          ? record.version
          : '',
      }
    }
  }
  catch {
    // 没有可读的 package.json 时使用通用标题。
  }
  return { name: '', version: '' }
}

function toRelativeFile(root: string, file: string): string {
  const relative = path.relative(root, file).replaceAll('\\', '/')
  if (!relative || relative.startsWith('..') || path.isAbsolute(relative))
    return path.basename(file)
  return relative
}

function isDefaultIgnoredFile(file: string): boolean {
  const normalized = file.replaceAll('\\', '/')
  return /(?:^|\/)(?:node_modules|\.git)(?:\/|$)/.test(normalized)
}

function toEndpointList(value: FooterEndpoint[]): FooterEndpoint[] {
  const endpoints: FooterEndpoint[] = []
  for (const item of value) {
    if (!item || typeof item.url !== 'string' || !item.url.trim())
      continue
    const label = typeof item.label === 'string' && item.label.trim()
      ? item.label.trim()
      : undefined
    endpoints.push(label
      ? {
          label,
          url: item.url.trim(),
        }
      : {
          url: item.url.trim(),
        })
  }
  return endpoints
}

function toInfoList(value: string[]): string[] {
  return value.filter(item => typeof item === 'string' && item.trim()).map(item => item.trim())
}

// Vite CLI 在同一轮调用中依次打印横幅、地址和快捷键提示。
// 首次地址输出结束后立即还原 info，保留用户随后按 u 查询地址的行为。
function replaceStartupOutput(logger: Logger, isActive: () => boolean, showsUrl: (url: string) => boolean): () => void {
  const original = logger.info
  let restoring = false
  const info: Logger['info'] = (message, options) => {
    const line = stripVTControlCharacters(message).trim()
    const banner = /^VITE v\S+(?:\s+\S+)?(?:\s+ready in \d+ ms)?$/.test(line)
    const address = /^➜\s+(?:Local|Network):\s+(?:(https?:\/\/\S+)|use --host to expose$)/.exec(line)
    const hint = /^➜\s+press h(?: \+ enter)? to show help$/.test(line)
    // 同地址重启不一定打印地址。此时下一次 printUrls() 可能已经是手动查询。
    if ((address || hint || line === 'server restarted.') && !restoring) {
      restoring = true
      queueMicrotask(restore)
    }
    if (!isActive() || !(banner || address || hint) || (address?.[1] && !showsUrl(address[1])))
      original.call(logger, message, options)
  }
  function restore(): void {
    if (logger.info === info)
      logger.info = original
  }
  logger.info = info
  return restore
}

/**
 * 在 Vite 开发服务器与 `vite preview` 的交互式终端底部固定显示状态栏。
 * 地址来自实际监听结果，热更新信息来自客户端连接事件与 `hotUpdate` / `handleHotUpdate` 钩子。
 */
export function devServerFooter(options: DevServerFooterOptions = {}): Plugin {
  const labels: FooterLabels = resolveFooterLabels(options.locale, options.labels)
  const hmrLabel = options.hmrLabel?.trim() || 'Vite HMR'
  let devController: Controller | undefined

  function resolveEnabled(stdout: FooterOutput): boolean {
    return options.enabled ?? isInteractive(stdout, process.env)
  }

  function resolveColor(enabled: boolean): boolean {
    return options.color ?? (enabled && !process.env.NO_COLOR)
  }

  function createController(
    server: ServerLike,
    isPreview: boolean,
    stdout: FooterOutput,
  ): Controller {
    const enabled = resolveEnabled(stdout)
    if (!enabled) {
      return {
        dispose: () => undefined,
        disposeImmediately: () => undefined,
        recordUpdate: () => undefined,
      }
    }

    const color = resolveColor(true)
    const root = server.config.root
    const meta = readProjectMeta(root)
    const name = options.name !== undefined
      ? options.name.trim() || 'Vite'
      : meta.name || 'Vite'
    const version = options.version !== undefined
      ? options.version.trim()
      : meta.version
    const state: RuntimeState = {
      phase: 'starting',
      mode: server.config.mode,
      root,
      base: server.config.base ?? '/',
      localUrls: [],
      networkUrls: [],
      clients: 0,
      updates: 0,
      lastFile: '',
    }

    const resolveContext = (): FooterContext => ({
      command: isPreview ? 'preview' : 'dev',
      mode: state.mode,
      root: state.root,
      base: state.base,
      localUrls: [...state.localUrls],
      networkUrls: [...state.networkUrls],
    })

    const resolveEndpoints = (context: FooterContext): FooterEndpoint[] => {
      const endpoints: FooterEndpoint[] = state.localUrls.map(url => ({ url }))
      // 绑定指定网卡时 Vite 可能只提供 network，此时首个网络地址就是主访问地址。
      if (options.includeNetworkUrls)
        endpoints.push(...state.networkUrls.map(url => ({ label: labels.networkLabel, url })))
      else if (!endpoints.length && state.networkUrls[0])
        endpoints.push({ label: labels.networkLabel, url: state.networkUrls[0] })
      const extra = typeof options.endpoints === 'function'
        ? options.endpoints(context)
        : options.endpoints ?? []
      endpoints.push(...toEndpointList(extra))
      return endpoints
    }

    const resolveInfo = (context: FooterContext): string[] => {
      const info = [`mode ${state.mode}`]
      if (state.base && state.base !== '/')
        info.push(`base ${state.base}`)
      const extra = typeof options.info === 'function'
        ? options.info(context)
        : options.info ?? []
      info.push(...toInfoList(extra))
      return info
    }

    const resolveTitle = (context: FooterContext): string => {
      if (typeof options.title === 'function')
        return options.title(context)
      if (typeof options.title === 'string')
        return options.title
      const modeLabel = isPreview ? labels.previewMode : labels.devMode
      return `${name}${version
        ? ` ${version}`
        : ''} · ${modeLabel}`
    }

    const resolveStatus = (): FooterStatus => {
      const context = resolveContext()
      let hotReload: FooterHotReload
      if (isPreview) {
        hotReload = {
          state: 'unsupported',
          engine: hmrLabel,
          detail: labels.staticPreview,
        }
      }
      else if (state.phase !== 'ready') {
        hotReload = { state: 'starting', engine: hmrLabel }
      }
      else {
        hotReload = {
          state: state.clients > 0
            ? 'connected'
            : 'ready',
          engine: hmrLabel,
          clients: state.clients,
          updates: state.updates,
          ...(state.lastFile
            ? { lastFile: state.lastFile }
            : {}),
        }
      }
      const hint = isPreview
        ? options.previewHint ?? labels.previewHint
        : options.hint ?? labels.devHint
      return {
        title: resolveTitle(context),
        endpoints: resolveEndpoints(context),
        hotReload,
        info: resolveInfo(context),
        hint,
      }
    }

    const footer = createTerminalFooter({
      stdout,
      enabled: true,
      color,
      render: (columns, useColor) => buildFooterLines(resolveStatus(), { columns, color: useColor, labels }),
    })

    let disposed = false
    const timerHandles: Array<ReturnType<typeof setTimeout>> = []
    const cleanupCallbacks: Array<() => void> = []

    const disposeInternal = (immediate: boolean): boolean => {
      if (disposed)
        return false
      disposed = true
      for (const cleanup of cleanupCallbacks.splice(0))
        cleanup()
      for (const timer of timerHandles.splice(0))
        clearTimeout(timer)
      footer.stop(immediate)
      return true
    }

    const controller: Controller = {
      dispose: () => {
        if (!disposeInternal(false))
          return
        if (activeFooters.get(stdout) === controller)
          activeFooters.delete(stdout)
        if (devController === controller)
          devController = undefined
      },
      disposeImmediately: () => {
        if (!disposeInternal(true))
          return
        if (activeFooters.get(stdout) === controller)
          activeFooters.delete(stdout)
        if (devController === controller)
          devController = undefined
      },
      recordUpdate: (file: string) => {
        if (disposed || isPreview)
          return
        const context = resolveContext()
        if (options.ignoreUpdate) {
          if (options.ignoreUpdate(file, context))
            return
        }
        else if (isDefaultIgnoredFile(file)) {
          return
        }
        state.updates += 1
        state.lastFile = toRelativeFile(state.root, file)
        footer.refresh()
      },
    }

    const syncUrls = (): void => {
      if (disposed)
        return
      const resolved = server.resolvedUrls
      const local = normalizeUrls(resolved?.local)
      const network = normalizeUrls(resolved?.network)
      if (local.length > 0 || network.length > 0) {
        state.localUrls = local
        state.networkUrls = network
        return
      }
      // Vite 预览服务器在 listening 事件之后才填充 resolvedUrls；先使用配置端口，稍后同步实际地址。
      if (state.phase === 'ready' && state.localUrls.length === 0 && state.networkUrls.length === 0) {
        const configuredPort = isPreview
          ? server.config.preview?.port
          : server.config.server?.port
        const port = Number.isInteger(configuredPort) && Number(configuredPort) > 0
          ? Number(configuredPort)
          : (isPreview ? DEFAULT_PREVIEW_PORT : DEFAULT_DEV_PORT)
        state.localUrls = [`http://localhost:${port}/`]
        state.networkUrls = []
      }
    }

    const refreshUrls = (): void => {
      const { localUrls, networkUrls } = state
      syncUrls()
      if (localUrls.join('\n') !== state.localUrls.join('\n') || networkUrls.join('\n') !== state.networkUrls.join('\n'))
        footer.refresh()
    }

    let restoreStartupOutput: (() => void) | undefined
    const onListening = (): void => {
      if (disposed)
        return
      state.phase = 'ready'
      syncUrls()
      footer.refresh()
      for (const delay of URL_SYNC_DELAYS) {
        const timer = setTimeout(() => {
          if (disposed)
            return
          refreshUrls()
          // 没有启动日志的程序化调用也必须结束过滤，避免长期接管 logger。
          if (server.resolvedUrls || delay === URL_SYNC_DELAYS.at(-1))
            restoreStartupOutput?.()
        }, delay)
        timer.unref?.()
        timerHandles.push(timer)
      }
    }

    const onConnect = (): void => {
      if (disposed)
        return
      state.clients += 1
      footer.refresh()
    }

    const onDisconnect = (): void => {
      if (disposed)
        return
      state.clients = Math.max(0, state.clients - 1)
      footer.refresh()
    }

    const hotChannel = isPreview
      ? undefined
      : server.hot
    // Vite 7+ 的 HMR 通道会发出客户端连接/断开事件；Vite 5/6 需通过 ws connection 统计。
    if (hotChannel?.on && VITE_MAJOR >= 7) {
      hotChannel.on('vite:client:connect', onConnect)
      hotChannel.on('vite:client:disconnect', onDisconnect)
      cleanupCallbacks.push(() => {
        hotChannel.off?.('vite:client:connect', onConnect)
        hotChannel.off?.('vite:client:disconnect', onDisconnect)
      })
    }
    else if (server.ws?.on && !isPreview) {
      const onConnection = (...args: unknown[]): void => {
        const socket = args[0] as SocketLike | undefined
        onConnect()
        socket?.once?.('close', onDisconnect)
      }
      server.ws.on('connection', onConnection)
      cleanupCallbacks.push(() => {
        server.ws?.off?.('connection', onConnection)
      })
    }

    const httpServer = server.httpServer
    httpServer?.once('listening', onListening)
    httpServer?.once('close', controller.dispose)
    cleanupCallbacks.push(() => {
      httpServer?.off?.('listening', onListening)
      httpServer?.off?.('close', controller.dispose)
    })

    const onProcessExit = (): void => {
      controller.disposeImmediately()
    }
    process.once('exit', onProcessExit)
    cleanupCallbacks.push(() => {
      process.off('exit', onProcessExit)
    })

    // Ctrl+C（SIGINT）等终止信号默认不会触发 exit 事件；由插件先同步清除状态栏，
    // 移除自身监听后若没有其它处理者，再恢复默认信号终止行为，不吞掉中断语义。
    for (const signal of TERMINATION_SIGNALS) {
      const onSignal = (): void => {
        controller.disposeImmediately()
        if (process.listenerCount(signal) === 0) {
          try {
            process.kill(process.pid, signal)
          }
          catch {
            const signalNumber = osConstants.signals[signal] ?? 0
            process.exit(128 + signalNumber)
          }
        }
      }
      process.on(signal, onSignal)
      cleanupCallbacks.push(() => {
        process.off(signal, onSignal)
      })
    }

    activeFooters.get(stdout)?.dispose()
    activeFooters.set(stdout, controller)
    if (!isPreview)
      devController = controller
    footer.start()
    if (options.replaceViteOutput && server.config.logger && httpServer) {
      restoreStartupOutput = replaceStartupOutput(server.config.logger, footer.isActive, (url) => {
        // CLI 可能先于延迟同步定时器打印地址，先按实际监听结果更新面板。
        refreshUrls()
        return footer.showsUrl(normalizeUrl(url))
      })
      cleanupCallbacks.push(restoreStartupOutput)
    }
    if (httpServer?.listening)
      onListening()

    return controller
  }

  return {
    name: PLUGIN_NAME,
    config(_config, env) {
      if (env.command === 'serve' && options.disableClearScreen !== false)
        return { clearScreen: false }
    },
    configureServer(server) {
      const stdout = options.stdout ?? process.stdout
      createController(server as unknown as ServerLike, false, stdout)
    },
    configurePreviewServer(server) {
      if (options.preview === false)
        return
      const stdout = options.stdout ?? process.stdout
      createController(server as unknown as ServerLike, true, stdout)
    },
    hotUpdate(hotOptions) {
      const environmentName = (this as { environment?: { name?: string } }).environment?.name
      if (environmentName && environmentName !== 'client')
        return
      const file = typeof hotOptions.file === 'string'
        ? hotOptions.file
        : ''
      if (file)
        devController?.recordUpdate(file)
    },
    handleHotUpdate(context) {
      // 仅 Vite 5 会调用该兼容钩子；Vite 6+ 定义 hotUpdate 后不再触发 handleHotUpdate。
      if (context?.file)
        devController?.recordUpdate(context.file)
    },
  }
}
