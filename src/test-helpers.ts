// 文件说明：测试辅助工具：伪 TTY 输出流、事件源、临时项目夹具与异步等待；仅测试使用，不进入发布入口。

import type { FooterOutput } from './types'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

/** 可观测写入的伪终端输出流，支持 resize 监听与尺寸切换。 */
export class FakeFooterOutput implements FooterOutput {
  isTTY: boolean
  rows: number
  columns: number
  writes: string[] = []
  fd?: number
  private resizeListeners = new Set<() => void>()

  constructor(options: { isTTY?: boolean, rows?: number, columns?: number, fd?: number } = {}) {
    this.isTTY = options.isTTY ?? true
    this.rows = options.rows ?? 24
    this.columns = options.columns ?? 100
    if (options.fd !== undefined)
      this.fd = options.fd
  }

  write(chunk: string): boolean {
    this.writes.push(chunk)
    return true
  }

  on(_event: 'resize', listener: () => void): this {
    this.resizeListeners.add(listener)
    return this
  }

  off(_event: 'resize', listener: () => void): this {
    this.resizeListeners.delete(listener)
    return this
  }

  resize(rows: number, columns?: number): void {
    this.rows = rows
    if (columns !== undefined)
      this.columns = columns
    for (const listener of [...this.resizeListeners])
      listener()
  }

  resizeListenerCount(): number {
    return this.resizeListeners.size
  }

  output(): string {
    return this.writes.join('')
  }

  clearOutput(): void {
    this.writes = []
  }
}

/** 最小 EventEmitter：支持 on/once/off/emit 与监听器计数。 */
export class FakeEmitter {
  private listeners = new Map<string, Array<(...args: unknown[]) => void>>()

  on(event: string, listener: (...args: unknown[]) => void): this {
    const list = this.listeners.get(event) ?? []
    list.push(listener)
    this.listeners.set(event, list)
    return this
  }

  once(event: string, listener: (...args: unknown[]) => void): this {
    const wrapped = (...args: unknown[]): void => {
      this.off(event, wrapped)
      listener(...args)
    }
    return this.on(event, wrapped)
  }

  off(event: string, listener: (...args: unknown[]) => void): this {
    const list = this.listeners.get(event)
    if (list) {
      const index = list.indexOf(listener)
      if (index >= 0)
        list.splice(index, 1)
    }
    return this
  }

  emit(event: string, ...args: unknown[]): void {
    for (const listener of [
      ...(this.listeners.get(event) ?? []),
    ])
      listener(...args)
  }

  listenerCount(event: string): number {
    return this.listeners.get(event)?.length ?? 0
  }
}

export interface FakeDevServer {
  config: {
    root: string
    mode: string
    base: string
    server: { port: number }
    preview: { port: number }
  }
  resolvedUrls: { local: string[], network: string[] }
  httpServer: FakeEmitter & { listening: boolean }
  hot?: FakeEmitter
  ws?: FakeEmitter
  listen: (urls?: string[], network?: string[]) => void
  close: () => void
  emitWsConnection: (socket?: FakeEmitter) => void
}

/** 构造与 Vite 开发/预览服务器接口匹配的伪服务器；`viteless` 时模拟 Vite 5（仅 ws）。 */
export function createFakeServer(options: {
  root: string
  mode?: string
  base?: string
  port?: number
  previewPort?: number
  viteless?: boolean
}): FakeDevServer {
  const httpServer = Object.assign(new FakeEmitter(), { listening: false })
  const hot = options.viteless
    ? undefined
    : new FakeEmitter()
  const ws = new FakeEmitter()
  const server: FakeDevServer = {
    config: {
      root: options.root,
      mode: options.mode ?? 'development',
      base: options.base ?? '/',
      server: { port: options.port ?? 5173 },
      preview: { port: options.previewPort ?? 4173 },
    },
    resolvedUrls: { local: [], network: [] },
    httpServer,
    ...(hot
      ? { hot }
      : {}),
    ws,
    listen(urls, network) {
      if (urls)
        server.resolvedUrls.local = urls
      if (network)
        server.resolvedUrls.network = network
      httpServer.listening = true
      httpServer.emit('listening')
    },
    close() {
      httpServer.listening = false
      httpServer.emit('close')
    },
    emitWsConnection(socket) {
      server.ws?.emit('connection', socket ?? new FakeEmitter())
    },
  }
  return server
}

export interface FixtureProject {
  root: string
  cleanup: () => void
}

/** 创建带 package.json 的临时项目根目录。 */
export function createFixtureProject(packageJson: Record<string, unknown> | null = {}): FixtureProject {
  const root = mkdtempSync(path.join(tmpdir(), 'vite-footer-fixture-'))
  if (packageJson !== null)
    writeFileSync(path.join(root, 'package.json'), `${JSON.stringify(packageJson, null, 2)}\n`)
  return {
    root,
    cleanup: () => rmSync(root, { recursive: true, force: true }),
  }
}

/** 创建可运行的 Vite 项目夹具（index.html + src/main.ts）。 */
export function createViteFixture(): FixtureProject {
  const fixture = createFixtureProject({
    name: 'footer-fixture',
    version: '0.1.0',
    type: 'module',
    private: true,
  })
  mkdirSync(path.join(fixture.root, 'src'), { recursive: true })
  writeFileSync(path.join(fixture.root, 'index.html'), [
    '<!DOCTYPE html>',
    '<html><head><meta charset="UTF-8"><title>footer fixture</title></head>',
    '<body><div id="app"></div><script type="module" src="/src/main.ts"></script></body></html>',
  ].join('\n'))
  writeFileSync(path.join(fixture.root, 'src/main.ts'), 'document.querySelector("#app")!.textContent = "hello"\n')
  return fixture
}

/** 轮询等待条件成立，超时抛出带描述的 Error。 */
export async function waitFor(condition: () => boolean, description: string, timeoutMs = 15_000): Promise<void> {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (condition())
      return
    await new Promise(resolve => setTimeout(resolve, 50))
  }
  throw new Error(`等待超时：${description}`)
}
