#!/usr/bin/env node

/**
 * 在已安装指定 Vite 版本的环境中验证本插件：
 * - 开发服务器状态栏的本地地址与 HMR 就绪；
 * - WebSocket 客户端连接/断开统计（Node 提供全局 WebSocket 时）；
 * - 修改源码后更新次数与最近文件；
 * - 关闭服务器后恢复滚动区域；
 * - 预览服务器状态栏与静态预览提示。
 *
 * 用法（在临时目录安装 vite@<版本> 与本包 tarball 后执行）：
 *   node path/to/scripts/compat-check.mjs
 */

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import process from 'node:process'
import { createServer, preview, version } from 'vite'
import devServerFooter from 'vite-plugin-dev-server-footer'

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))

async function waitFor(condition, label, timeoutMs = 15_000) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (condition())
      return
    await sleep(50)
  }
  throw new Error(`等待超时：${label}`)
}

function extractToken(clientCode, config) {
  if (typeof config.localWebSocketToken === 'string' && config.localWebSocketToken)
    return config.localWebSocketToken
  if (typeof config.webSocketToken === 'string' && config.webSocketToken)
    return config.webSocketToken
  const match = clientCode.match(/__WS_TOKEN__\s*=\s*["'`]([^"'`]+)["'`]/)
    ?? clientCode.match(/token=([\w-]+)/)
  return match?.[1] ?? ''
}

function createStdout() {
  const writes = []
  return {
    writes,
    output: () => writes.join(''),
    stream: {
      isTTY: true,
      rows: 30,
      columns: 120,
      write(chunk) {
        writes.push(chunk)
        return true
      },
      on() {},
      off() {},
    },
  }
}

async function checkDev(root) {
  const stdout = createStdout()
  const plugin = devServerFooter({
    stdout: stdout.stream,
    enabled: true,
    color: false,
    name: 'compat-fixture',
    version: '0.1.0',
  })
  const server = await createServer({
    root,
    configFile: false,
    logLevel: 'silent',
    plugins: [plugin],
    server: {
      host: '127.0.0.1',
      port: 0,
      strictPort: false,
    },
  })

  let ws
  let restored = false
  try {
    await server.listen()
    const localUrl = server.resolvedUrls?.local?.[0]
    if (!localUrl)
      throw new Error('Vite 未返回本地监听地址')
    await waitFor(
      () => stdout.output().includes('Vite HMR ready') && stdout.output().includes(localUrl),
      '开发状态栏显示实际地址与 HMR 就绪',
    )
    if (stdout.output().includes('\x1B[32m'))
      throw new Error('color: false 时不应输出颜色序列')

    const wsToken = extractToken(await (await fetch(`${localUrl}@vite/client`)).text(), server.config)
    if (typeof WebSocket === 'function') {
      const wsUrl = `ws://127.0.0.1:${new URL(localUrl).port}/?token=${wsToken}`
      ws = new WebSocket(wsUrl, 'vite-hmr')
      await new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('HMR WebSocket 连接超时')), 5_000)
        ws.addEventListener('open', () => {
          clearTimeout(timer)
          resolve()
        })
        ws.addEventListener('error', () => {
          clearTimeout(timer)
          reject(new Error('HMR WebSocket 连接失败'))
        })
      })
      await waitFor(() => stdout.output().includes('Vite HMR connected') && stdout.output().includes('1 client'), '客户端连接计数')
      ws.close()
      await waitFor(() => stdout.output().includes('waiting for client'), '客户端断开后的等待状态')
    }
    else {
      console.log('当前 Node 不提供全局 WebSocket，跳过客户端连接计数检查。')
    }

    // 等待 chokidar 完成初始扫描后再写入源码。
    await sleep(800)
    writeFileSync(path.join(root, 'src/main.ts'), 'document.body.textContent = "updated"\n')
    await waitFor(() => stdout.output().includes('1 update') && stdout.output().includes('last src/main.ts'), '源码更新统计')
  }
  finally {
    try {
      ws?.close()
    }
    catch {
      // 忽略已关闭 WebSocket 的重复关闭错误。
    }
    await server.close()
    await sleep(100)
    restored = stdout.output().includes('\x1B[r')
  }
  if (!restored)
    throw new Error('开发服务器关闭后未检测到滚动区域恢复序列')
}

async function checkPreview(root) {
  mkdirSync(path.join(root, 'dist'), { recursive: true })
  writeFileSync(path.join(root, 'dist/index.html'), '<!DOCTYPE html><html><body>preview</body></html>\n')
  const stdout = createStdout()
  const plugin = devServerFooter({
    stdout: stdout.stream,
    enabled: true,
    color: false,
    name: 'compat-fixture',
    version: '0.1.0',
  })
  const server = await preview({
    root,
    configFile: false,
    logLevel: 'silent',
    plugins: [plugin],
    preview: {
      host: '127.0.0.1',
      port: 0,
      strictPort: false,
    },
  })
  let restored = false
  try {
    await waitFor(
      () => stdout.output().includes('local preview')
        && stdout.output().includes('static preview, no hot reload')
        && /http:\/\/127\.0\.0\.1:\d+\//.test(stdout.output()),
      '预览状态栏显示实际地址与静态预览提示',
    )
  }
  finally {
    await server.close()
    await sleep(100)
    restored = stdout.output().includes('\x1B[r')
  }
  if (!restored)
    throw new Error('预览服务器关闭后未检测到滚动区域恢复序列')
}

async function main() {
  const root = mkdtempSync(path.join(tmpdir(), 'vite-footer-compat-'))
  mkdirSync(path.join(root, 'src'), { recursive: true })
  writeFileSync(path.join(root, 'package.json'), `${JSON.stringify({ name: 'compat-fixture', version: '0.1.0', type: 'module' })}\n`)
  writeFileSync(path.join(root, 'index.html'), '<!DOCTYPE html><html><body><script type="module" src="/src/main.ts"></script></body></html>\n')
  writeFileSync(path.join(root, 'src/main.ts'), 'document.body.textContent = "hello"\n')
  try {
    await checkDev(root)
    await checkPreview(root)
  }
  finally {
    rmSync(root, { recursive: true, force: true })
  }
  console.log(`Vite ${version}: 开发与预览状态栏、HMR 更新、客户端计数与关闭恢复验证通过。`)
}

main().catch((error) => {
  const message = error instanceof Error
    ? error.message
    : String(error)
  console.error(message)
  process.exitCode = 1
})
