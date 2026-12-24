// 文件说明：集成测试：使用真实 Vite 开发/预览服务器验证状态栏地址、HMR 更新、预览静态状态与关闭恢复。

import { mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { createLogger, createServer, preview } from 'vite'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { devServerFooter } from './plugin'
import { createViteFixture, FakeFooterOutput, waitFor } from './test-helpers'

const ESC = '\u001B'
const cleanups: Array<() => Promise<void> | void> = []

afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) {
    try {
      await cleanup()
    }
    catch {
      // 清理失败不应掩盖测试断言结果。
    }
  }
})

describe('真实 Vite 集成', () => {
  it.each(['dev', 'preview'])('%s 仅替代首次启动信息，保留诊断及后续手动查询地址', async (command) => {
    const fixture = createViteFixture()
    cleanups.push(fixture.cleanup)
    mkdirSync(path.join(fixture.root, 'dist'))
    const stdout = new FakeFooterOutput()
    const logger = createLogger('silent')
    const info = vi.fn()
    logger.info = info
    logger.warn = vi.fn()
    logger.error = vi.fn()
    const config = {
      root: fixture.root,
      configFile: false as const,
      customLogger: logger,
      plugins: [
        devServerFooter({ stdout, enabled: true, replaceViteOutput: true }),
      ],
      server: { host: '127.0.0.1', port: 0 },
      preview: { host: '127.0.0.1', port: 0 },
    }
    const server = command === 'preview'
      ? await preview(config)
      : await createServer(config)
    cleanups.push(() => server.close())
    if ('listen' in server)
      await server.listen()
    info.mockClear()
    if (command === 'dev')
      logger.info(`\n  ${ESC}[32mVITE v8.4.4${ESC}[0m  staging  ready in 123 ms\n`, { clear: true })
    server.printUrls()
    logger.info('  ➜  press h + enter to show help')
    expect(info).not.toHaveBeenCalled()
    logger.info('hmr update /src/main.ts', { timestamp: true })
    logger.warn('warning')
    logger.error('error')
    expect(info).toHaveBeenCalledWith('hmr update /src/main.ts', { timestamp: true })
    expect(logger.warn).toHaveBeenCalledWith('warning')
    expect(logger.error).toHaveBeenCalledWith('error')
    await Promise.resolve()
    expect(logger.info).toBe(info)
    server.printUrls()
    expect(info).toHaveBeenCalledWith(expect.stringContaining('Local'))
  })

  it('没有启动地址输出也会还原 logger，同端口重启后首次查询立即打印地址', async () => {
    const fixture = createViteFixture()
    cleanups.push(fixture.cleanup)
    const logger = createLogger('silent')
    const info = vi.fn()
    logger.info = info
    const stdout = new FakeFooterOutput()
    const server = await createServer({
      root: fixture.root,
      configFile: false,
      customLogger: logger,
      plugins: [
        devServerFooter({ stdout, enabled: true, replaceViteOutput: true }),
      ],
      server: { host: '127.0.0.1', port: 0 },
    })
    cleanups.push(() => server.close())
    await server.listen()
    await vi.waitFor(() => expect(logger.info).toBe(info))
    const url = server.resolvedUrls?.local[0]
    expect(url).toBeTruthy()
    await server.restart()
    expect(server.resolvedUrls?.local).toContain(url)
    info.mockClear()
    server.printUrls()
    expect(info).toHaveBeenCalledWith(expect.stringContaining('Local'))
  })

  it('开发服务器底部显示实际地址、HMR 就绪与源码更新记录，关闭时恢复滚动区域', async () => {
    const fixture = createViteFixture()
    const stdout = new FakeFooterOutput({ rows: 30, columns: 120 })
    const plugin = devServerFooter({
      stdout,
      enabled: true,
      color: false,
      name: 'footer-fixture',
      version: '0.1.0',
    })
    const server = await createServer({
      root: fixture.root,
      configFile: false,
      logLevel: 'silent',
      plugins: [plugin],
      server: {
        host: '127.0.0.1',
        port: 0,
        strictPort: false,
      },
    })
    cleanups.push(async () => {
      await server.close()
      fixture.cleanup()
    })

    await server.listen()
    await waitFor(
      () => stdout.output().includes('Vite HMR ready') && stdout.output().includes('waiting for client'),
      '开发服务器状态栏就绪',
    )
    const ready = stdout.output()
    expect(ready).toContain(`${ESC}[1;25r`)
    expect(ready).toContain(`${ESC}[26;1H${ESC}[2K  footer-fixture 0.1.0 · local dev`)
    expect(ready).toContain('http://127.0.0.1:')
    expect(ready).toContain('mode development')
    expect(ready).toContain('0 updates')

    // 等待 chokidar 完成初始扫描后再修改源码，避免在监听器就绪前写入。
    await new Promise(resolve => setTimeout(resolve, 800))
    stdout.clearOutput()
    writeFileSync(path.join(fixture.root, 'src/main.ts'), 'document.querySelector("#app")!.textContent = "updated"\n')
    await waitFor(() => stdout.output().includes('1 update'), '源码变更触发 HMR 更新统计')
    const updated = stdout.output()
    expect(updated).toContain('last src/main.ts')
    expect(updated).toContain('Vite HMR ready')

    stdout.clearOutput()
    await server.close()
    const closed = stdout.output()
    expect(closed).toContain(`${ESC}[26;1H${ESC}[J`)
    expect(closed).toContain(`${ESC}[r`)
  })

  it('预览服务器使用实际地址并展示静态预览状态', async () => {
    const fixture = createViteFixture()
    const distDir = path.join(fixture.root, 'dist')
    mkdirSync(distDir, { recursive: true })
    writeFileSync(path.join(distDir, 'index.html'), '<!DOCTYPE html><html><body>preview</body></html>')

    const stdout = new FakeFooterOutput({ rows: 24, columns: 120 })
    const plugin = devServerFooter({
      stdout,
      enabled: true,
      color: false,
      name: 'footer-fixture',
      version: '0.1.0',
    })
    const server = await preview({
      root: fixture.root,
      configFile: false,
      logLevel: 'silent',
      plugins: [plugin],
      preview: {
        host: '127.0.0.1',
        port: 0,
        strictPort: false,
      },
    })
    cleanups.push(async () => {
      await server.close()
      fixture.cleanup()
    })

    await waitFor(
      () => stdout.output().includes('static preview, no hot reload') && /http:\/\/(?:127\.0\.0\.1|localhost):\d+\//.test(stdout.output()),
      '预览服务器状态栏就绪',
    )
    const ready = stdout.output()
    expect(ready).toContain('footer-fixture 0.1.0 · local preview')
    expect(ready).toContain('static preview, no hot reload')
    expect(ready).toContain('mode production')

    stdout.clearOutput()
    await server.close()
    const closed = stdout.output()
    expect(closed).toContain(`${ESC}[20;1H${ESC}[J`)
    expect(closed).toContain(`${ESC}[r`)
  })
})
