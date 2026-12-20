// 文件说明：集成测试：使用真实 Vite 开发/预览服务器验证状态栏地址、HMR 更新、预览静态状态与关闭恢复。

import { mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { createServer, preview } from 'vite'
import { afterEach, describe, expect, it } from 'vitest'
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
