// 文件说明：终端底部固定状态栏的纯渲染与生命周期：ANSI 样式、CJK 宽度截断、滚动区域、resize 与退出恢复。

import type {
  FooterEndpoint,
  FooterHotReload,
  FooterLabels,
  FooterOutput,
  FooterRenderOptions,
  FooterStatus,
} from './types'
import { writeSync } from 'node:fs'
import process from 'node:process'
import { enLabels } from './labels'

const ESC = '\u001B'
const RESET = `${ESC}[0m`
const DIM = `${ESC}[90m`
const BOLD = `${ESC}[1m`
const GREEN = `${ESC}[32m`
const YELLOW = `${ESC}[33m`
const ANSI_SGR = new RegExp(`^${ESC}\\[[0-9;]*m`)
const ANSI_ALL = new RegExp(`${ESC}\\[[0-9;]*m`, 'g')

/** 状态栏固定占用 5 行。 */
export const FOOTER_HEIGHT = 5
const MIN_ROWS_MARGIN = 5
// buildFooterLines 至少使用 20 列。预留末列，避免右下角自动换行。
const MIN_COLUMNS = 21

interface TerminalFooterOptions {
  stdout: FooterOutput
  /** 按当前列数与颜色开关渲染 5 行状态栏。 */
  render: (columns: number, color: boolean) => string[]
  enabled?: boolean
  color?: boolean
}

interface TerminalFooter {
  start: () => void
  stop: (immediate?: boolean) => void
  refresh: () => void
  isActive: () => boolean
  showsUrl: (url: string) => boolean
}

function paint(text: string, code: string, color: boolean): string {
  return color
    ? `${code}${text}${RESET}`
    : text
}

/** 将换行与控制字符替换为空格，避免用户文案破坏固定 5 行的终端布局。 */
function sanitizeText(value: string): string {
  let text = ''
  for (const char of String(value)) {
    const code = char.codePointAt(0) ?? 0
    text += code < 0x20 || code === 0x7F
      ? ' '
      : char
  }
  return text.replace(/\s+/g, ' ').trim()
}

function stripAnsi(text: string): string {
  return text.replace(ANSI_ALL, '')
}

function isWideCodePoint(codePoint: number): boolean {
  return codePoint >= 0x1100 && (
    codePoint <= 0x115F
    || codePoint === 0x2329
    || codePoint === 0x232A
    || (codePoint >= 0x2E80 && codePoint <= 0xA4CF && codePoint !== 0x303F)
    || (codePoint >= 0xAC00 && codePoint <= 0xD7A3)
    || (codePoint >= 0xF900 && codePoint <= 0xFAFF)
    || (codePoint >= 0xFE10 && codePoint <= 0xFE19)
    || (codePoint >= 0xFE30 && codePoint <= 0xFE6F)
    || (codePoint >= 0xFF00 && codePoint <= 0xFF60)
    || (codePoint >= 0xFFE0 && codePoint <= 0xFFE6)
    || (codePoint >= 0x1F300 && codePoint <= 0x1FAFF)
    || (codePoint >= 0x20000 && codePoint <= 0x3FFFD)
  )
}

/** 计算终端显示宽度：中日韩文字与全角符号按 2 列，其余按 1 列，ANSI 序列不计入宽度。 */
export function displayWidth(text: string): number {
  let width = 0
  for (const char of stripAnsi(text)) {
    const codePoint = char.codePointAt(0)
    if (codePoint !== undefined) {
      width += isWideCodePoint(codePoint)
        ? 2
        : 1
    }
  }
  return width
}

/** 按终端显示宽度截断带 ANSI 样式的单行文本，超出时保留样式复位并追加省略号。 */
function truncateAnsi(text: string, columns: number): string {
  const max = Number.isFinite(columns) && columns > 0
    ? Math.floor(columns)
    : 100
  if (displayWidth(text) <= max)
    return text
  if (max <= 1)
    return '…'

  let output = ''
  let width = 0
  let index = 0
  while (index < text.length) {
    if (text[index] === ESC) {
      const match = ANSI_SGR.exec(text.slice(index))
      if (match) {
        output += match[0]
        index += match[0].length
        continue
      }
    }
    const codePoint = text.codePointAt(index)
    if (codePoint === undefined)
      break
    const char = String.fromCodePoint(codePoint)
    const charWidth = isWideCodePoint(codePoint)
      ? 2
      : 1
    if (width + charWidth > max - 1)
      break
    output += char
    width += charWidth
    index += char.length
  }
  return `${output}${text.includes(ESC)
    ? RESET
    : ''}…`
}

function formatEndpoints(endpoints: FooterEndpoint[], labels: FooterLabels, color: boolean): string {
  if (endpoints.length === 0)
    return paint(sanitizeText(labels.starting), YELLOW, color)

  return endpoints.map((endpoint) => {
    const url = paint(sanitizeText(endpoint.url), `${BOLD}${GREEN}`, color)
    const label = endpoint.label
      ? sanitizeText(endpoint.label)
      : ''
    return label
      ? `${paint(label, DIM, color)} ${url}`
      : url
  }).join(paint(' · ', DIM, color))
}

function formatHotReload(hotReload: FooterHotReload, labels: FooterLabels, color: boolean): string {
  if (hotReload.state === 'unsupported')
    return paint(`— ${sanitizeText(hotReload.detail ?? labels.staticPreview)}`, DIM, color)

  const engine = sanitizeText(hotReload.engine) || 'Vite HMR'
  if (hotReload.state === 'starting')
    return paint(`○ ${engine} ${sanitizeText(labels.starting)}`, YELLOW, color)

  const parts: string[] = [
    paint(`● ${engine} ${sanitizeText(hotReload.state === 'connected'
      ? labels.connected
      : labels.ready)}`, GREEN, color),
  ]
  if (hotReload.state === 'connected') {
    if (hotReload.clients !== undefined)
      parts.push(sanitizeText(labels.clients(hotReload.clients)))
  }
  else if (hotReload.clients !== undefined) {
    parts.push(hotReload.clients > 0
      ? sanitizeText(labels.clients(hotReload.clients))
      : sanitizeText(labels.waitingForClient))
  }
  if (hotReload.updates !== undefined)
    parts.push(sanitizeText(labels.updates(hotReload.updates)))

  let text = parts.join(paint(' · ', DIM, color))
  if (hotReload.lastFile) {
    const file = sanitizeText(hotReload.lastFile)
    text += `${paint(' · ', DIM, color)}${paint(sanitizeText(`${labels.lastFile} ${file}`), DIM, color)}`
  }
  return text
}

/**
 * 生成固定 5 行的底部状态栏文本。
 * 未启用颜色时结果不包含任何 ANSI 转义序列；所有行都会按显示宽度截断到 `columns` 以内。
 */
export function buildFooterLines(status: FooterStatus, options: FooterRenderOptions = {}): string[] {
  const columns = Math.max(20, Math.floor(options.columns ?? 100))
  const color = options.color ?? true
  const labels = options.labels ?? enLabels
  const arrow = paint('➜', BOLD, color)
  const info = status.info.map(sanitizeText).filter(Boolean).join(' · ') || '—'
  const hint = sanitizeText(status.hint ?? labels.devHint)
  const lines = [
    paint(`  ${sanitizeText(status.title)}`, DIM, color),
    `  ${arrow} ${sanitizeText(labels.addressLabel)}:  ${formatEndpoints(status.endpoints, labels, color)}`,
    `  ${arrow} ${sanitizeText(labels.hotReloadLabel)}:    ${formatHotReload(status.hotReload, labels, color)}`,
    `  ${arrow} ${sanitizeText(labels.infoLabel)}:  ${paint(info, DIM, color)}`,
    paint(`  ${hint}`, DIM, color),
  ]
  return lines.map(line => truncateAnsi(line, columns))
}

function isInteractive(output: FooterOutput, env: NodeJS.ProcessEnv): boolean {
  return Boolean(output.isTTY) && !env.CI && env.TERM !== 'dumb'
}

/**
 * 维护交互式终端底部的 5 行固定区域。
 * 滚动区域为第 1 行至 `rows - 5` 行，状态栏占用最后 5 行；日志在滚动区域底部写入并向上滚动。
 * 非 TTY、CI 或终端过小时不写入任何控制序列；resize、stop 时恢复默认滚动区域。
 */
export function createTerminalFooter(options: TerminalFooterOptions): TerminalFooter {
  const { stdout } = options
  const height = FOOTER_HEIGHT
  const enabled = options.enabled ?? isInteractive(stdout, process.env)
  const color = options.color ?? (enabled && !process.env.NO_COLOR)

  let rows = stdout.rows ?? 24
  let columns = stdout.columns ?? 100
  let running = false
  let active = false
  let footerTop = 2
  let lastText = ''
  let frame = ''
  let timer: ReturnType<typeof setInterval> | undefined

  // 不改写全局流的 write。仅在有其它输出的时间片里修复可能被擦除的区域。
  const stderr = stdout === process.stdout && process.stderr.isTTY
    ? process.stderr
    : undefined
  const bytesWritten = (): number => (stdout.bytesWritten ?? 0) + (stderr?.bytesWritten ?? 0)
  let lastBytes = 0

  const write = (text: string): void => {
    stdout.write(text)
    lastBytes = bytesWritten()
  }

  // Windows 下 TTY 的 stdout.write 是异步的，进程被 Ctrl+C 终止或触发 exit 时可能来不及刷出；
  // 终止路径优先用 fs.writeSync 同步写出纯 ASCII 清理序列。普通关闭与 resize 仍走流写入以保持顺序。
  const writeImmediate = (text: string): void => {
    if (typeof stdout.fd === 'number' && stdout.fd >= 0) {
      try {
        writeSync(stdout.fd, text)
        return
      }
      catch {
        // 自定义输出流可能没有可写的 fd，退回普通流写入。
      }
    }
    stdout.write(text)
  }

  function clearRegion(immediate = false): void {
    if (!active)
      return
    active = false
    lastText = ''
    // CSI r 会把光标移到左上角，因此先恢复滚动范围，再定位并擦除面板。
    // 调整窗口时保留日志位置；退出时让 shell 从腾出的第一行开始写入。
    const top = Math.max(1, Math.min(footerTop, (stdout.rows ?? rows) - height + 1))
    const erase = `${ESC}[r${ESC}[${top};1H${ESC}[J`
    const sequence = running
      ? `${ESC}7${erase}${ESC}8`
      : `${erase}${ESC}[?25h`
    if (immediate)
      writeImmediate(sequence)
    else
      write(sequence)
  }

  function repaint(): void {
    // 设置滚动区会复位光标。恢复日志列后重新定位到日志末行，即使原光标已落入面板也能恢复。
    const bottom = footerTop - 1
    // 先在屏幕末行执行 IND。正常时末行在滚动区外，光标不动。
    // 若日志重置了滚动区，IND 会将整屏上滚 5 行，为面板腾出空间，保留最新日志。
    const reserve = `${ESC}[${rows};1H${`${ESC}D`.repeat(height)}`
    write(`${ESC}7${reserve}${ESC}[1;${bottom}r${frame}${ESC}8${ESC}[${bottom}d`)
  }

  function draw(initial = false): void {
    if (!active)
      return
    const lines = options.render(columns - 1, color).slice(0, height)
    while (lines.length < height)
      lines.push('')
    const text = lines.join('\n')
    if (!initial && text === lastText)
      return
    lastText = text
    frame = ''
    for (let index = 0; index < height; index += 1)
      frame += `${ESC}[${footerTop + index};1H${ESC}[2K${lines[index] ?? ''}`
    if (initial) {
      const bottom = footerTop - 1
      write(`${ESC}[1;${bottom}r${ESC}[${bottom};1H${ESC}7${frame}${ESC}8`)
    }
    else {
      repaint()
    }
  }

  function applyRegion(): void {
    if (rows < height + MIN_ROWS_MARGIN || columns < MIN_COLUMNS)
      return
    footerTop = rows - height + 1
    active = true
    draw(true)
  }

  function onResize(): void {
    if (!running)
      return
    if (active)
      clearRegion()
    rows = stdout.rows ?? rows
    columns = stdout.columns ?? columns
    applyRegion()
  }

  // Windows 控制台的输入回显可能把光标推进面板。先回到日志区，再让 Vite 输出快捷键结果。
  const stdin = process.platform === 'win32' && stdout === process.stdout && process.stdin.isTTY
    ? process.stdin
    : undefined
  function onInput(chunk: string | Uint8Array): void {
    if (active && /[\r\n]/.test(String(chunk))) {
      const bottom = footerTop - 1
      write(`${ESC}[1;${bottom}r${ESC}[${bottom};1H\n${ESC}7${frame}${ESC}8`)
    }
  }

  function start(): void {
    if (running || !enabled)
      return
    running = true
    rows = stdout.rows ?? rows
    columns = stdout.columns ?? columns
    stdout.on?.('resize', onResize)
    stdin?.prependListener('data', onInput)
    applyRegion()
    if (stdout.bytesWritten !== undefined) {
      timer = setInterval(() => {
        // Windows 下未读取 stdin 时可能收不到 resize，getWindowSize() 也只返回缓存值。
        // Node 的可选刷新方法会更新 rows/columns 并在尺寸确实变化时触发 resize。
        if (process.platform === 'win32' && stdout === process.stdout && !process.stdout.destroyed)
          (stdout as FooterOutput & { _refreshSize?: () => void })._refreshSize?.()
        if ((stdout.rows ?? rows) !== rows || (stdout.columns ?? columns) !== columns)
          onResize()
        else if (active && bytesWritten() !== lastBytes)
          repaint()
      }, 200)
      timer.unref()
    }
  }

  function stop(immediate = false): void {
    if (!running)
      return
    running = false
    clearInterval(timer)
    stdin?.off('data', onInput)
    stdout.off?.('resize', onResize)
    clearRegion(immediate)
  }

  function refresh(): void {
    if (!running)
      return
    draw()
  }

  return {
    start,
    stop,
    refresh,
    isActive: () => active,
    showsUrl: url => active && stripAnsi(lastText.split('\n')[1] ?? '').split(' ').includes(url),
  }
}
