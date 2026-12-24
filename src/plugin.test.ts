// 文件说明：Vite 插件行为测试：配置钩子、dev/preview 生命周期、HMR 连接与更新统计、Vite 5 兼容与重启接管。

import type { DevServerFooterOptions, FooterContext } from './types'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { devServerFooter } from './plugin'
import { createFakeServer, createFixtureProject, FakeEmitter, FakeFooterOutput } from './test-helpers'

const ESC = '\u001B'
const fixtures: Array<{ cleanup: () => void }> = []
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

afterEach(() => {
  for (const fixture of fixtures.splice(0))
    fixture.cleanup()
  vi.unstubAllEnvs()
})

interface PluginHooks {
  config?: (config: unknown, env: { command: 'serve' | 'build' }) => unknown
  configureServer?: (server: unknown) => void
  configurePreviewServer?: (server: unknown) => void
  hotUpdate?: (this: { environment?: { name?: string } }, options: { file: string }) => void
  handleHotUpdate?: (context: { file: string }) => void
}

function asHooks(plugin: unknown): PluginHooks {
  return plugin as PluginHooks
}

function createFixture() {
  const fixture = createFixtureProject({ name: 'fixture-app', version: '1.2.3' })
  fixtures.push(fixture)
  return fixture
}

function createPlugin(stdout: FakeFooterOutput, options: DevServerFooterOptions = {}) {
  return devServerFooter({
    stdout,
    enabled: true,
    color: false,
    ...options,
  })
}

describe('配置钩子', () => {
  it('默认保留 Vite 输出，开启替代时小窗口仍显示启动信息，关闭时还原 logger', () => {
    const fixture = createFixture()
    const stdout = new FakeFooterOutput({ rows: 8 })
    const server = createFakeServer({ root: fixture.root })
    const info = vi.fn()
    const logger = { info }
    Object.assign(server.config, { logger })
    asHooks(createPlugin(stdout)).configureServer?.(server)
    expect(logger.info).toBe(info)
    server.close()

    asHooks(createPlugin(stdout, { replaceViteOutput: true })).configureServer?.(server)
    logger.info('  ➜  Local:   http://localhost:5173/')
    expect(info).toHaveBeenCalledOnce()
    server.close()
    expect(logger.info).toBe(info)
  })

  it.each(['dev', 'preview'])('%s 同步仅有的网络地址，只过滤面板完整显示的地址', (command) => {
    const fixture = createFixture()
    const stdout = new FakeFooterOutput()
    const server = createFakeServer({ root: fixture.root })
    const info = vi.fn()
    const logger = { info }
    Object.assign(server.config, { logger })
    const hooks = asHooks(createPlugin(stdout, { replaceViteOutput: true, includeNetworkUrls: true }))
    if (command === 'preview')
      hooks.configurePreviewServer?.(server)
    else
      hooks.configureServer?.(server)
    try {
      server.listen()
      stdout.clearOutput()
      const url = 'http://127.0.0.2:58081/'
      server.resolvedUrls.network = [url]
      logger.info(`  ➜  Network:  ${url}  Ethernet`)
      expect(stdout.output()).toContain(url)
      expect(stdout.output()).not.toContain('localhost')
      expect(info).not.toHaveBeenCalled()
      stdout.resize(24, 25)
      logger.info(`  ➜  Network:  ${url}`)
      expect(info).toHaveBeenCalledWith(expect.stringContaining(url), undefined)
    }
    finally {
      server.close()
    }
  })

  it('保留未列入状态栏的网络地址', () => {
    const fixture = createFixture()
    const stdout = new FakeFooterOutput()
    const server = createFakeServer({ root: fixture.root })
    const info = vi.fn()
    const logger = { info }
    Object.assign(server.config, { logger })
    asHooks(createPlugin(stdout, { replaceViteOutput: true })).configureServer?.(server)
    try {
      server.listen(['http://localhost:5173/'], ['http://192.168.1.8:5173/'])
      logger.info('  ➜  Local:  http://localhost:5173/')
      logger.info('  ➜  Network:  http://192.168.1.8:5173/')
      expect(info).toHaveBeenCalledOnce()
      expect(info).toHaveBeenCalledWith(expect.stringContaining('192.168.1.8'), undefined)
    }
    finally {
      server.close()
    }
  })

  it('serve 阶段默认关闭 Vite 清屏，可通过 disableClearScreen 恢复', () => {
    const hooks = asHooks(devServerFooter())
    expect(hooks.config?.({}, { command: 'serve' })).toEqual({ clearScreen: false })
    expect(hooks.config?.({}, { command: 'build' })).toBeUndefined()
    expect(asHooks(devServerFooter({ disableClearScreen: false })).config?.({}, { command: 'serve' })).toBeUndefined()
  })
})

describe('开发服务器状态栏', () => {
  it('启动、监听、HMR 连接与更新、关闭恢复的完整生命周期', () => {
    const fixture = createFixture()
    const stdout = new FakeFooterOutput({ rows: 24, columns: 120 })
    const server = createFakeServer({ root: fixture.root })
    const exitListenersBefore = process.listenerCount('exit')
    const plugin = createPlugin(stdout)
    const hooks = asHooks(plugin)

    hooks.configureServer?.(server)
    const pending = stdout.output()
    expect(pending).toContain(`${ESC}[1;19r`)
    expect(pending).toContain(`${ESC}[20;1H${ESC}[2K  fixture-app 1.2.3 · local dev`)
    expect(pending).toContain('starting…')
    expect(pending).toContain('Vite HMR starting…')
    expect(pending).toContain('mode development')
    expect(pending).not.toContain('http://localhost:5173/')
    expect(process.listenerCount('exit')).toBe(exitListenersBefore + 1)

    stdout.clearOutput()
    server.listen(['http://localhost:5174/'])
    const ready = stdout.output()
    expect(ready).toContain('Local URL:  http://localhost:5174/')
    expect(ready).toContain('Vite HMR ready')
    expect(ready).toContain('waiting for client')
    expect(ready).toContain('0 updates')

    stdout.clearOutput()
    server.hot?.emit('vite:client:connect')
    expect(stdout.output()).toContain('Vite HMR connected')
    expect(stdout.output()).toContain('1 client')

    stdout.clearOutput()
    hooks.hotUpdate?.call({
      environment: { name: 'client' },
    }, {
      file: path.join(fixture.root, 'src/App.vue'),
    })
    const updated = stdout.output()
    expect(updated).toContain('1 update')
    expect(updated).toContain('last src/App.vue')
    expect(updated).toContain('Vite HMR connected')

    stdout.clearOutput()
    hooks.hotUpdate?.call({
      environment: { name: 'ssr' },
    }, {
      file: path.join(fixture.root, 'src/server-only.ts'),
    })
    hooks.hotUpdate?.call({
      environment: { name: 'client' },
    }, {
      file: path.join(fixture.root, 'node_modules/pkg/index.js'),
    })
    hooks.hotUpdate?.call({
      environment: { name: 'client' },
    }, {
      file: path.join(fixture.root, '.git/index'),
    })
    expect(stdout.output()).toBe('')

    stdout.clearOutput()
    server.hot?.emit('vite:client:disconnect')
    const disconnected = stdout.output()
    expect(disconnected).toContain('Vite HMR ready')
    expect(disconnected).toContain('waiting for client')
    expect(disconnected).toContain('1 update')

    stdout.clearOutput()
    server.close()
    const closed = stdout.output()
    expect(closed).toContain(`${ESC}[20;1H${ESC}[J`)
    expect(closed).toContain(`${ESC}[r`)
    expect(process.listenerCount('exit')).toBe(exitListenersBefore)
  })

  it('使用自定义 ignoreUpdate、标题、基本信息与额外地址', () => {
    const fixture = createFixture()
    const stdout = new FakeFooterOutput({ rows: 30, columns: 160 })
    const server = createFakeServer({ root: fixture.root })
    let titleContext: FooterContext | undefined
    let endpointsContext: FooterContext | undefined
    const plugin = devServerFooter({
      stdout,
      enabled: true,
      color: false,
      title: (context) => {
        titleContext = context
        return `My App ${context.mode}`
      },
      info: context => [`API http://localhost:7001/api`, `urls ${context.localUrls.length}`],
      endpoints: (context) => {
        endpointsContext = context
        return [
          { label: 'API', url: 'http://localhost:7001/api' },
          { label: 'Docs', url: 'http://localhost:7001/docs' },
        ]
      },
      includeNetworkUrls: true,
      ignoreUpdate: file => file.endsWith('.md'),
    })
    const hooks = asHooks(plugin)
    hooks.configureServer?.(server)
    server.listen(['http://localhost:3000/'], ['http://192.168.1.8:3000/'])

    const text = stdout.output()
    expect(text).toContain('My App development')
    expect(text).toContain('http://localhost:3000/')
    expect(text).toContain('Network http://192.168.1.8:3000/')
    expect(text).toContain('API http://localhost:7001/api')
    expect(text).toContain('Docs http://localhost:7001/docs')
    expect(text).toContain('mode development')
    expect(text).toContain('urls 1')
    expect(titleContext?.localUrls).toEqual(['http://localhost:3000/'])
    expect(endpointsContext?.networkUrls).toEqual(['http://192.168.1.8:3000/'])

    stdout.clearOutput()
    hooks.hotUpdate?.call({
      environment: { name: 'client' },
    }, {
      file: path.join(fixture.root, 'README.md'),
    })
    expect(stdout.output()).toBe('')
    hooks.hotUpdate?.call({
      environment: { name: 'client' },
    }, {
      file: path.join(fixture.root, 'src/main.ts'),
    })
    expect(stdout.output()).toContain('1 update')
    expect(stdout.output()).toContain('last src/main.ts')
    server.close()
  })

  it('按下 Ctrl+C（SIGINT）中断时清除底部状态栏，并在没有其它处理器时恢复默认终止行为', () => {
    const fixture = createFixture()
    const stdout = new FakeFooterOutput({ rows: 24, columns: 120 })
    const server = createFakeServer({ root: fixture.root })
    const listenersBefore = new Map<NodeJS.Signals, number>()
    for (const signal of TERMINATION_SIGNALS)
      listenersBefore.set(signal, process.listenerCount(signal))
    const killSpy = vi.spyOn(process, 'kill').mockImplementation(() => true)
    const hooks = asHooks(createPlugin(stdout))

    hooks.configureServer?.(server)
    server.listen(['http://localhost:5173/'])
    const addedSignalHandler = (signal: NodeJS.Signals): (() => void) | undefined => {
      const before = listenersBefore.get(signal) ?? 0
      return process.listeners(signal).slice(before)[0] as (() => void) | undefined
    }
    for (const signal of TERMINATION_SIGNALS) {
      expect(process.listenerCount(signal) - (listenersBefore.get(signal) ?? 0)).toBe(1)
      expect(typeof addedSignalHandler(signal)).toBe('function')
    }

    stdout.clearOutput()
    addedSignalHandler('SIGINT')?.()
    const output = stdout.output()
    expect(output).toBe(`${ESC}[r${ESC}[20;1H${ESC}[J${ESC}[?25h`)
    for (const signal of TERMINATION_SIGNALS)
      expect(process.listenerCount(signal)).toBe(listenersBefore.get(signal))

    if (listenersBefore.get('SIGINT') === 0)
      expect(killSpy).toHaveBeenCalledWith(process.pid, 'SIGINT')
    else
      expect(killSpy).not.toHaveBeenCalled()
  })

  it('存在其它 SIGINT 处理器时只清理自身状态栏，不抢先终止进程', () => {
    const fixture = createFixture()
    const stdout = new FakeFooterOutput({ rows: 24, columns: 120 })
    const server = createFakeServer({ root: fixture.root })
    const otherHandler = (): void => undefined
    process.on('SIGINT', otherHandler)
    try {
      const listenerCountBefore = process.listenerCount('SIGINT')
      const killSpy = vi.spyOn(process, 'kill').mockImplementation(() => true)
      const hooks = asHooks(createPlugin(stdout))
      hooks.configureServer?.(server)
      server.listen(['http://localhost:5173/'])
      const added = process.listeners('SIGINT').slice(listenerCountBefore)[0] as (() => void) | undefined
      expect(typeof added).toBe('function')

      stdout.clearOutput()
      added?.()
      expect(stdout.output()).toBe(`${ESC}[r${ESC}[20;1H${ESC}[J${ESC}[?25h`)
      expect(killSpy).not.toHaveBeenCalled()
      expect(process.listeners('SIGINT')).toContain(otherHandler)
      expect(process.listenerCount('SIGINT')).toBe(listenerCountBefore)
    }
    finally {
      process.off('SIGINT', otherHandler)
    }
  })

  it('读取 package.json 作为默认名称与版本；缺失时回退到 Vite', () => {
    const stdoutA = new FakeFooterOutput({ rows: 24, columns: 100 })
    const fixtureA = createFixture()
    const serverA = createFakeServer({ root: fixtureA.root })
    asHooks(createPlugin(stdoutA)).configureServer?.(serverA)
    expect(stdoutA.output()).toContain('fixture-app 1.2.3 · local dev')
    serverA.close()

    const stdoutB = new FakeFooterOutput({ rows: 24, columns: 100 })
    const fixtureB = createFixtureProject(null)
    fixtures.push(fixtureB)
    const serverB = createFakeServer({ root: fixtureB.root })
    asHooks(createPlugin(stdoutB)).configureServer?.(serverB)
    expect(stdoutB.output()).toContain('Vite · local dev')
    serverB.close()

    const stdoutC = new FakeFooterOutput({ rows: 24, columns: 100 })
    const serverC = createFakeServer({ root: fixtureA.root })
    asHooks(devServerFooter({
      stdout: stdoutC,
      enabled: true,
      color: false,
      version: '',
    })).configureServer?.(serverC)
    expect(stdoutC.output()).toContain('fixture-app · local dev')
    expect(stdoutC.output()).not.toContain('fixture-app 1.2.3')
    serverC.close()
  })

  it('缺少 hot 通道时回退到 ws connection/close，并使用兼容的 handleHotUpdate 钩子', () => {
    const fixture = createFixture()
    const stdout = new FakeFooterOutput({ rows: 24, columns: 120 })
    const server = createFakeServer({ root: fixture.root, viteless: true })
    const plugin = devServerFooter({ stdout, enabled: true, color: false })
    const hooks = asHooks(plugin)
    hooks.configureServer?.(server)
    server.listen(['http://localhost:5173/'])

    const socket = new FakeEmitter()
    server.emitWsConnection(socket)
    expect(stdout.output()).toContain('Vite HMR connected')
    expect(stdout.output()).toContain('1 client')

    stdout.clearOutput()
    hooks.handleHotUpdate?.({
      file: path.join(fixture.root, 'src/main.ts'),
    })
    expect(stdout.output()).toContain('1 update')
    expect(stdout.output()).toContain('last src/main.ts')

    stdout.clearOutput()
    socket.emit('close')
    expect(stdout.output()).toContain('Vite HMR ready')
    expect(stdout.output()).toContain('waiting for client')
    server.close()
  })

  it('同一输出流上的新服务器接管状态栏，旧服务器关闭不清除新状态栏', () => {
    const fixture = createFixture()
    const stdout = new FakeFooterOutput({ rows: 24, columns: 120 })
    const serverA = createFakeServer({ root: fixture.root, port: 5173 })
    const serverB = createFakeServer({ root: fixture.root, port: 5175 })
    const plugin = devServerFooter({ stdout, enabled: true, color: false })
    const hooks = asHooks(plugin)

    hooks.configureServer?.(serverA)
    serverA.listen(['http://localhost:5173/'])
    stdout.clearOutput()

    hooks.configureServer?.(serverB)
    serverB.listen(['http://localhost:5175/'])
    expect(stdout.output()).toContain('http://localhost:5175/')

    stdout.clearOutput()
    serverA.close()
    expect(stdout.output()).toBe('')

    stdout.clearOutput()
    serverB.close()
    expect(stdout.output()).toContain(`${ESC}[20;1H${ESC}[J`)
    expect(stdout.output()).toContain(`${ESC}[r`)
  })

  it('终端过小或非 TTY/CI/禁用时不绘制；NO_COLOR 时不着色', () => {
    const fixture = createFixture()

    const nonTty = new FakeFooterOutput({ isTTY: false })
    const nonTtyServer = createFakeServer({ root: fixture.root })
    asHooks(devServerFooter({ stdout: nonTty })).configureServer?.(nonTtyServer)
    nonTtyServer.listen(['http://localhost:5173/'])
    nonTtyServer.close()
    expect(nonTty.writes).toHaveLength(0)

    const disabled = new FakeFooterOutput()
    const disabledServer = createFakeServer({ root: fixture.root })
    asHooks(createPlugin(disabled, { enabled: false })).configureServer?.(disabledServer)
    disabledServer.close()
    expect(disabled.writes).toHaveLength(0)

    vi.stubEnv('TERM', 'xterm-256color')
    vi.stubEnv('CI', 'true')
    const ciStdout = new FakeFooterOutput()
    const ciServer = createFakeServer({ root: fixture.root })
    asHooks(devServerFooter({ stdout: ciStdout })).configureServer?.(ciServer)
    ciServer.close()
    expect(ciStdout.writes).toHaveLength(0)
    vi.unstubAllEnvs()

    vi.stubEnv('CI', '')
    vi.stubEnv('TERM', 'xterm-256color')
    vi.stubEnv('NO_COLOR', '1')
    const noColorStdout = new FakeFooterOutput({ rows: 24, columns: 120 })
    const noColorServer = createFakeServer({ root: fixture.root })
    asHooks(devServerFooter({ stdout: noColorStdout })).configureServer?.(noColorServer)
    noColorServer.listen(['http://localhost:5173/'])
    expect(noColorStdout.output()).toContain('http://localhost:5173/')
    expect(noColorStdout.output()).not.toContain(`${ESC}[32m`)
    expect(noColorStdout.output()).not.toContain(`${ESC}[33m`)
    noColorServer.close()
    vi.unstubAllEnvs()
  })
})

describe('预览服务器状态栏', () => {
  it('展示静态预览与延迟到达的实际地址；preview:false 时完全禁用', async () => {
    const fixture = createFixture()
    const stdout = new FakeFooterOutput({ rows: 24, columns: 120 })
    const server = createFakeServer({ root: fixture.root, mode: 'production' })
    const plugin = createPlugin(stdout)
    const hooks = asHooks(plugin)
    hooks.configurePreviewServer?.(server)
    expect(stdout.output()).toContain('fixture-app 1.2.3 · local preview')
    expect(stdout.output()).toContain('static preview, no hot reload')
    expect(stdout.output()).toContain('mode production')

    stdout.clearOutput()
    server.listen()
    expect(stdout.output()).toContain('http://localhost:4173/')

    stdout.clearOutput()
    server.resolvedUrls.local = ['http://127.0.0.1:4999/']
    await new Promise(resolve => setTimeout(resolve, 80))
    expect(stdout.output()).toContain('http://127.0.0.1:4999/')
    expect(stdout.output()).toContain('static preview, no hot reload')

    stdout.clearOutput()
    server.close()
    expect(stdout.output()).toContain(`${ESC}[20;1H${ESC}[J`)
    expect(stdout.output()).toContain(`${ESC}[r`)

    const disabledStdout = new FakeFooterOutput()
    const disabledServer = createFakeServer({ root: fixture.root })
    asHooks(createPlugin(disabledStdout, { preview: false })).configurePreviewServer?.(disabledServer)
    disabledServer.close()
    expect(disabledStdout.writes).toHaveLength(0)
  })

  it('中文预览文案与自定义提示', () => {
    const fixture = createFixture()
    const stdout = new FakeFooterOutput({ rows: 24, columns: 120 })
    const server = createFakeServer({ root: fixture.root, mode: 'production' })
    const hooks = asHooks(createPlugin(stdout, {
      locale: 'zh-CN',
      name: '测试应用',
      version: '2.0.0',
      previewHint: '按 Ctrl+C 停止 · 预览产物已构建',
    }))
    hooks.configurePreviewServer?.(server)
    server.listen(['http://localhost:4173/'])
    const text = stdout.output()
    expect(text).toContain('测试应用 2.0.0 · 本地预览')
    expect(text).toContain('本地地址')
    expect(text).toContain('静态预览，无热更新')
    expect(text).toContain('按 Ctrl+C 停止 · 预览产物已构建')
    server.close()
  })
})
