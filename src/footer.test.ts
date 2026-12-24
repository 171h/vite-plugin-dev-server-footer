// 文件说明：状态栏渲染与终端生命周期测试：文案、颜色、宽度截断、TTY/CI、滚动区域、resize 与恢复。

import type { FooterStatus } from './types'
import { Buffer } from 'node:buffer'
import { closeSync, mkdtempSync, openSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import xterm from '@xterm/headless'
import { describe, expect, it, vi } from 'vitest'
import { buildFooterLines, createTerminalFooter, displayWidth } from './footer'
import { enLabels, zhCNLabels } from './labels'
import { FakeFooterOutput } from './test-helpers'

const ESC = '\u001B'

function createStatus(overrides: Partial<FooterStatus> = {}): FooterStatus {
  return {
    title: 'my-app 1.2.3 · local dev',
    endpoints: [
      { url: 'http://localhost:5173/' },
    ],
    hotReload: {
      state: 'ready',
      engine: 'Vite HMR',
      clients: 0,
      updates: 0,
    },
    info: ['mode development', 'API http://localhost:5173/api'],
    hint: enLabels.devHint,
    ...overrides,
  }
}

describe('buildFooterLines 文本渲染', () => {
  it('输出固定 5 行，包含绿色地址、HMR 连接/更新与基本信息', () => {
    const lines = buildFooterLines(createStatus({
      hotReload: {
        state: 'connected',
        engine: 'Vite HMR',
        clients: 1,
        updates: 2,
        lastFile: 'src/App.vue',
      },
    }), { columns: 120 })

    expect(lines).toHaveLength(5)
    const text = lines.join('\n')
    expect(text).toContain(`${ESC}[1m${ESC}[32mhttp://localhost:5173/${ESC}[0m`)
    expect(text).toContain('my-app 1.2.3 · local dev')
    expect(text).toContain('Vite HMR connected')
    expect(text).toContain('1 client')
    expect(text).toContain('2 updates')
    expect(text).toContain('last src/App.vue')
    expect(text).toContain('mode development')
    expect(text).toContain('API http://localhost:5173/api')
    expect(text).toContain('Press Ctrl+C to stop')
  })

  it('支持中文文案与自定义标签', () => {
    const lines = buildFooterLines(createStatus({
      title: '我的应用 1.2.3 · 本地开发',
      hotReload: {
        state: 'connected',
        engine: 'Vite HMR',
        clients: 2,
        updates: 3,
        lastFile: 'src/pages/Home.vue',
      },
      hint: zhCNLabels.devHint,
    }), { columns: 120, labels: zhCNLabels })
    const text = lines.join('\n')
    expect(text).toContain('我的应用 1.2.3 · 本地开发')
    expect(text).toContain('本地地址')
    expect(text).toContain('热更新')
    expect(text).toContain('Vite HMR 已连接')
    expect(text).toContain('2 个页面')
    expect(text).toContain('更新 3 次')
    expect(text).toContain('最近 src/pages/Home.vue')
    expect(text).toContain('基本信息')
    expect(text).toContain('按 Ctrl+C 停止')
  })

  it('按状态展示启动中、等待连接与静态预览', () => {
    const starting = buildFooterLines(createStatus({
      endpoints: [],
      hotReload: { state: 'starting', engine: 'Vite HMR' },
    }), { color: false }).join('\n')
    expect(starting).toContain('Local URL:  starting…')
    expect(starting).toContain('○ Vite HMR starting…')

    const ready = buildFooterLines(createStatus(), { color: false }).join('\n')
    expect(ready).toContain('● Vite HMR ready')
    expect(ready).toContain('waiting for client')
    expect(ready).toContain('0 updates')

    const preview = buildFooterLines(createStatus({
      title: 'my-app 1.2.3 · local preview',
      hotReload: { state: 'unsupported', engine: 'Vite HMR', detail: enLabels.staticPreview },
      hint: enLabels.previewHint,
    }), { color: false }).join('\n')
    expect(preview).toContain('static preview, no hot reload')
    expect(preview).toContain('local preview')

    const previewZh = buildFooterLines(createStatus({
      hotReload: { state: 'unsupported', engine: 'Vite HMR' },
    }), { color: false, labels: zhCNLabels }).join('\n')
    expect(previewZh).toContain('静态预览，无热更新')
  })

  it('支持带标签的额外地址与多地址行', () => {
    const text = buildFooterLines(createStatus({
      endpoints: [
        { url: 'http://localhost:5173/' },
        { label: 'Network', url: 'http://192.168.1.10:5173/' },
        { label: 'API', url: 'http://localhost:5173/api' },
      ],
    }), { color: false, columns: 160 }).join('\n')
    expect(text).toContain('http://localhost:5173/ · Network http://192.168.1.10:5173/ · API http://localhost:5173/api')
  })

  it('关闭颜色时不输出 ANSI 序列', () => {
    const text = buildFooterLines(createStatus(), { color: false }).join('\n')
    expect(text).not.toContain(ESC)
    expect(text).toContain('http://localhost:5173/')
  })

  it('按终端显示宽度截断长 URL、基本信息与最近文件，兼容中文宽字符', () => {
    const text = buildFooterLines(createStatus({
      endpoints: [
        { url: `http://localhost:5173/${'very-long-segment-'.repeat(8)}` },
      ],
      hotReload: {
        state: 'connected',
        engine: 'Vite HMR',
        clients: 1,
        updates: 12,
        lastFile: `src/${'很长的目录/'.repeat(10)}file.vue`,
      },
      info: [`mode development · ${'很长的基本信息'.repeat(12)}`],
    }), { color: false, columns: 60, labels: zhCNLabels })
    for (const line of text)
      expect(displayWidth(line)).toBeLessThanOrEqual(60)
    expect(text.filter(line => line.includes('…')).length).toBeGreaterThanOrEqual(3)
    const colored = buildFooterLines(createStatus({
      endpoints: [
        { url: `http://localhost:5173/${'x'.repeat(200)}` },
      ],
      info: [
        '很长的基本信息'.repeat(20),
      ],
    }), { columns: 50, labels: zhCNLabels })
    for (const line of colored)
      expect(displayWidth(line)).toBeLessThanOrEqual(50)
    expect(colored.join('\n')).toContain(ESC)
  })

  it('清理文案中的换行与控制字符，避免破坏 5 行布局', () => {
    const lines = buildFooterLines(createStatus({
      title: 'my-app\nsecond line',
      info: ['mode development\nwith newline', 'tab\there'],
      hint: 'Press Ctrl+C\rto stop',
    }), { color: false })
    expect(lines).toHaveLength(5)
    expect(lines.join('\n')).not.toContain('\n\n')
    expect(lines[0]).toContain('my-app second line')
    expect(lines[3]).toContain('mode development with newline')
  })
})

describe('displayWidth', () => {
  it('按 CJK 全角字符占 2 列、ANSI 不计入宽度', () => {
    expect(displayWidth('abc')).toBe(3)
    expect(displayWidth('中文')).toBe(4)
    expect(displayWidth('a中b')).toBe(4)
    expect(displayWidth(`${ESC}[32m中文${ESC}[0m`)).toBe(4)
    expect(displayWidth('·')).toBe(1)
  })
})

describe('createTerminalFooter 固定区域生命周期', () => {
  it.each([
    ['轮询前缩放', 'resize', 30, true],
    ['轮询前停止', 'stop', 30, true],
    ['轮询前立即停止', 'exit', 30, true],
    ['只重置滚动区', 'refresh', 8, false],
    ['跨块重置并连续输出', 'split', 30, false],
    ['绕过输出流后缩放', 'direct', 30, true],
  ] as const)('%s 时保留每一行日志且没有残留面板', async (_, action, count, clear) => {
    vi.useFakeTimers({
      toFake: ['setInterval', 'clearInterval'],
    })
    const term = new xterm.Terminal({
      cols: 100,
      rows: 24,
      convertEol: true,
      allowProposedApi: true,
    })
    const stdout = Object.assign(new FakeFooterOutput(), { bytesWritten: 0 })
    const write = (chunk: string) => {
      stdout.bytesWritten += Buffer.byteLength(chunk)
      term.write(chunk)
      return true
    }
    stdout.write = write
    const footer = createTerminalFooter({
      stdout,
      enabled: true,
      render: () => ['footer', 'url', 'hmr', 'info', 'hint'],
    })
    const logs = Array.from({ length: count }, (_, i) => `L${i + 1}`)
    const flush = () => new Promise<void>(resolve => term.write('', resolve))
    try {
      footer.start()
      const body = `${clear
        ? `${ESC}[2J${ESC}[H`
        : ''}${logs.join('\n')}\n`
      if (action === 'split') {
        stdout.write(`${ESC}[`)
        stdout.write(`r${body}`)
      }
      else if (action === 'direct') {
        write(`${ESC}[r${body}`)
      }
      else {
        stdout.write(`${ESC}[r${body}`)
      }
      await flush()
      if (action === 'resize' || action === 'direct') {
        term.resize(102, 24)
        stdout.resize(24, 102)
      }
      else if (action === 'stop' || action === 'exit') {
        footer.stop(action === 'exit')
      }
      else {
        vi.advanceTimersByTime(200)
      }
      await flush()
      const buffer = term.buffer.active
      const lines = Array.from({ length: buffer.length }, (_, row) => buffer.getLine(row)?.translateToString(true))
      const expected = action === 'stop' || action === 'exit'
        ? []
        : ['footer', 'url', 'hmr', 'info', 'hint']
      expect(lines.filter(Boolean)).toEqual([
        ...logs,
        ...expected,
      ])
      if (expected.length)
        expect(lines.slice(-5)).toEqual(expected)
    }
    finally {
      footer.stop()
      term.dispose()
      vi.useRealTimers()
    }
    expect(stdout.write).toBe(write)
  })

  it('保护跨块字节流时保留回调、背压、非全屏滚动区和后装的写入方法', () => {
    const chunks: Array<string | Uint8Array> = []
    const original = (chunk: string | Uint8Array, callback?: () => void) => {
      chunks.push(chunk)
      callback?.()
      return false
    }
    const stdout = { write: original, rows: 24, columns: 100 }
    const footer = createTerminalFooter({
      stdout,
      enabled: true,
      render: () => ['footer'],
    })
    footer.start()
    try {
      const other = Buffer.from(`${ESC}[2;12r`)
      expect(stdout.write(other)).toBe(false)
      expect(chunks.at(-1)).toBe(other)
      const callback = vi.fn()
      stdout.write(Buffer.from(`${ESC}[1;`))
      const raw = Buffer.from([0xE6, 0x97])
      const end = Buffer.concat([
        Buffer.from('24r'),
        raw,
      ])
      expect(stdout.write(end, callback)).toBe(false)
      expect(callback).toHaveBeenCalledOnce()
      expect(chunks.at(-1)).toEqual(Buffer.concat([
        Buffer.from(`24r${ESC}[1;19r${ESC}[19;1H`),
        raw,
      ]))
      const guarded = stdout.write
      const later = (chunk: string | Uint8Array) => guarded(chunk)
      stdout.write = later
      footer.stop()
      expect(stdout.write).toBe(later)
      stdout.write(`${ESC}[r`)
      expect(chunks.at(-1)).toBe(`${ESC}[r`)
    }
    finally {
      footer.stop()
    }
  })

  it('重置滚动区后保留终端历史中的全部日志，正常重绘不滚动面板', async () => {
    vi.useFakeTimers({
      toFake: ['setInterval', 'clearInterval'],
    })
    const term = new xterm.Terminal({
      cols: 100,
      rows: 24,
      convertEol: true,
      allowProposedApi: true,
    })
    const stdout = Object.assign(new FakeFooterOutput(), { bytesWritten: 0 })
    stdout.write = (chunk) => {
      stdout.bytesWritten += Buffer.byteLength(chunk)
      term.write(chunk)
      return true
    }
    const footer = createTerminalFooter({
      stdout,
      enabled: true,
      render: () => ['footer'],
    })
    const logs = Array.from({ length: 30 }, (_, i) => `L${i + 1}`)
    try {
      footer.start()
      stdout.write(`${ESC}[r${ESC}[2J${ESC}[H${logs.join('\n')}\n`)
      for (const next of ['', 'L31']) {
        if (next) {
          logs.push(next)
          stdout.write(`${next}\n`)
        }
        vi.advanceTimersByTime(200)
        await new Promise<void>(resolve => term.write('', resolve))
        const buffer = term.buffer.active
        const lines = Array.from({ length: buffer.length }, (_, row) => buffer.getLine(row)?.translateToString(true))
        expect(lines.filter(Boolean)).toEqual([...logs, 'footer'])
        expect(lines.at(-7)).toBe(logs.at(-1))
        expect(lines.at(-5)).toBe('footer')
      }
    }
    finally {
      footer.stop()
      term.dispose()
      vi.useRealTimers()
    }
  })

  it('连续日志和清屏后恢复滚动区域，空闲和停止后不再写入', () => {
    vi.useFakeTimers()
    const stdout = Object.assign(new FakeFooterOutput(), { bytesWritten: 0 })
    const write = stdout.write.bind(stdout)
    stdout.write = (chunk) => {
      stdout.bytesWritten += Buffer.byteLength(chunk)
      return write(chunk)
    }
    const render = vi.fn((columns: number) => buildFooterLines(createStatus(), { columns, color: false }))
    const footer = createTerminalFooter({
      stdout,
      enabled: true,
      color: true,
      render,
    })
    try {
      footer.start()
      stdout.write(`${ESC}[r${ESC}[2J${'log\n'.repeat(100)}`)
      stdout.clearOutput()
      vi.advanceTimersByTime(1000)
      expect(stdout.writes).toHaveLength(1)
      expect(stdout.output()).toContain(`${ESC}[1;19r${ESC}[20;1H${ESC}[2K  my-app`)
      expect(stdout.output()).toMatch(/19d$/)
      expect(render).toHaveBeenCalledTimes(1)

      // 模拟终端改变尺寸但未发送 resize。
      stdout.columns = 19
      vi.advanceTimersByTime(200)
      expect(footer.isActive()).toBe(false)
      stdout.resize(24, 40)
      expect(footer.isActive()).toBe(true)
      expect(render).toHaveBeenLastCalledWith(39, true)
      footer.stop()
      stdout.clearOutput()
      stdout.bytesWritten += 100
      vi.advanceTimersByTime(1000)
      expect(stdout.output()).toBe('')
      expect(vi.getTimerCount()).toBe(0)
    }
    finally {
      footer.stop()
      vi.useRealTimers()
    }
  })

  it('tTY 下把状态栏固定在最后 5 行，状态变化后刷新并保持日志滚动区', () => {
    const stdout = new FakeFooterOutput({ rows: 24, columns: 120 })
    let status = createStatus({
      endpoints: [],
      hotReload: { state: 'starting', engine: 'Vite HMR' },
    })
    const footer = createTerminalFooter({
      stdout,
      enabled: true,
      color: false,
      render: (columns, color) => buildFooterLines(status, { columns, color, labels: enLabels }),
    })
    footer.start()
    expect(footer.isActive()).toBe(true)
    const started = stdout.output()
    expect(started).toContain(`${ESC}[1;19r`)
    expect(started).toContain(`${ESC}[19;1H`)
    expect(started).toContain(`${ESC}[20;1H${ESC}[2K  my-app 1.2.3 · local dev`)
    expect(started).not.toContain(`${ESC}[19;1H${ESC}[2K  my-app`)

    stdout.clearOutput()
    status = createStatus({
      hotReload: {
        state: 'connected',
        engine: 'Vite HMR',
        clients: 1,
        updates: 3,
        lastFile: 'src/App.vue',
      },
    })
    footer.refresh()
    const refreshed = stdout.output()
    expect(refreshed).toContain('http://localhost:5173/')
    expect(refreshed).toContain('Vite HMR connected')
    expect(refreshed).toContain('3 updates')
    expect(refreshed).toContain('src/App.vue')
    // 状态未变化时不重复写入。
    stdout.clearOutput()
    footer.refresh()
    expect(stdout.output()).toBe('')

    stdout.clearOutput()
    footer.stop()
    // 退出后光标应可见且停在原面板首行，不能再复位到屏幕顶部。
    expect(stdout.output()).toBe(`${ESC}[r${ESC}[20;1H${ESC}[J${ESC}[?25h`)
    expect(footer.isActive()).toBe(false)
    expect(stdout.resizeListenerCount()).toBe(0)
  })

  it('resize 时重算区域；终端过小时暂停并在恢复后重建', () => {
    const stdout = new FakeFooterOutput({ rows: 24, columns: 100 })
    const footer = createTerminalFooter({
      stdout,
      enabled: true,
      color: false,
      render: (columns, color) => buildFooterLines(createStatus(), { columns, color, labels: enLabels }),
    })
    footer.start()
    expect(stdout.output()).toContain(`${ESC}[1;19r`)

    stdout.clearOutput()
    stdout.resize(30, 120)
    expect(stdout.output()).toContain(`${ESC}7${ESC}[r${ESC}[20;1H${ESC}[J${ESC}8`)
    expect(stdout.output()).toContain(`${ESC}[1;25r`)
    expect(stdout.output()).toContain(`${ESC}[26;1H${ESC}[2K  my-app`)
    expect(footer.isActive()).toBe(true)

    stdout.clearOutput()
    stdout.resize(8, 100)
    expect(Object.hasOwn(stdout, 'write')).toBe(false)
    expect(footer.isActive()).toBe(false)
    expect(stdout.output()).toContain(`${ESC}[r`)

    stdout.clearOutput()
    stdout.resize(24, 100)
    expect(footer.isActive()).toBe(true)
    expect(stdout.output()).toContain(`${ESC}[1;19r`)
    expect(stdout.output()).toContain(`${ESC}[20;1H${ESC}[2K  my-app`)
    footer.stop()
  })

  it('立即停止时通过 fd 同步清除状态栏，便于进程退出前刷出', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'vite-footer-sync-'))
    const file = path.join(dir, 'sync.log')
    const fd = openSync(file, 'w')
    try {
      const stdout = new FakeFooterOutput({ rows: 24, columns: 120, fd })
      const footer = createTerminalFooter({
        stdout,
        enabled: true,
        color: false,
        render: (columns, color) => buildFooterLines(createStatus(), { columns, color, labels: enLabels }),
      })
      footer.start()
      expect(footer.isActive()).toBe(true)
      expect(stdout.output()).toContain(`${ESC}[1;19r`)

      stdout.clearOutput()
      footer.stop(true)
      expect(footer.isActive()).toBe(false)
      // 终止路径绕过异步 stdout 队列，同步写入底层 fd。
      expect(stdout.output()).toBe('')
      const syncOutput = readFileSync(file, 'utf8')
      expect(syncOutput).toBe(`${ESC}[r${ESC}[20;1H${ESC}[J${ESC}[?25h`)
    }
    finally {
      closeSync(fd)
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('初始终端过小时不绘制，恢复到足够行数后自动绘制', () => {
    const stdout = new FakeFooterOutput({ rows: 9, columns: 100 })
    const footer = createTerminalFooter({
      stdout,
      enabled: true,
      color: false,
      render: (columns, color) => buildFooterLines(createStatus(), { columns, color, labels: enLabels }),
    })
    footer.start()
    expect(footer.isActive()).toBe(false)
    expect(stdout.output()).toBe('')

    stdout.resize(20, 100)
    expect(footer.isActive()).toBe(true)
    expect(stdout.output()).toContain(`${ESC}[1;15r`)
    expect(stdout.output()).toContain(`${ESC}[16;1H${ESC}[2K  my-app`)
    footer.stop()
  })

  it('非 TTY 不写入任何内容', () => {
    const stdout = new FakeFooterOutput({ isTTY: false, rows: 24, columns: 100 })
    const footer = createTerminalFooter({
      stdout,
      render: (columns, color) => buildFooterLines(createStatus(), { columns, color }),
    })
    footer.start()
    footer.refresh()
    footer.stop()
    expect(footer.isActive()).toBe(false)
    expect(stdout.writes).toHaveLength(0)
  })

  it('cI 或 NO_COLOR 环境下禁用绘制或颜色', () => {
    vi.stubEnv('TERM', 'xterm-256color')
    vi.stubEnv('CI', 'true')
    try {
      const ciStdout = new FakeFooterOutput()
      const ciFooter = createTerminalFooter({
        stdout: ciStdout,
        render: (columns, color) => buildFooterLines(createStatus(), { columns, color }),
      })
      ciFooter.start()
      expect(ciFooter.isActive()).toBe(false)
      expect(ciStdout.writes).toHaveLength(0)
    }
    finally {
      vi.unstubAllEnvs()
    }

    vi.stubEnv('CI', '')
    vi.stubEnv('TERM', 'xterm-256color')
    vi.stubEnv('NO_COLOR', '1')
    try {
      const noColorStdout = new FakeFooterOutput()
      const noColorFooter = createTerminalFooter({
        stdout: noColorStdout,
        render: (columns, color) => buildFooterLines(createStatus(), { columns, color }),
      })
      noColorFooter.start()
      expect(noColorFooter.isActive()).toBe(true)
      // NO_COLOR 只关闭着色，光标移动与滚动区域控制序列仍然需要输出。
      expect(noColorStdout.output()).not.toContain(`${ESC}[32m`)
      expect(noColorStdout.output()).not.toContain(`${ESC}[33m`)
      noColorFooter.stop()
    }
    finally {
      vi.unstubAllEnvs()
    }
  })
})
