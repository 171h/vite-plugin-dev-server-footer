// 文件说明：内置中英文文案与标签合并：默认提供英文，可通过 locale 切换中文并逐项覆盖。

import type { FooterLabels, FooterLocale } from './types'

export const enLabels: FooterLabels = {
  addressLabel: 'Local URL',
  hotReloadLabel: 'Hot reload',
  infoLabel: 'Info',
  starting: 'starting…',
  ready: 'ready',
  connected: 'connected',
  waitingForClient: 'waiting for client',
  clients: count => `${count} ${count === 1
    ? 'client'
    : 'clients'}`,
  updates: count => `${count} ${count === 1
    ? 'update'
    : 'updates'}`,
  lastFile: 'last',
  networkLabel: 'Network',
  staticPreview: 'static preview, no hot reload',
  devMode: 'local dev',
  previewMode: 'local preview',
  devHint: 'Press Ctrl+C to stop · Save a file to trigger hot reload',
  previewHint: 'Press Ctrl+C to stop · Static preview has no hot reload',
}

export const zhCNLabels: FooterLabels = {
  addressLabel: '本地地址',
  hotReloadLabel: '热更新',
  infoLabel: '基本信息',
  starting: '正在启动…',
  ready: '已就绪',
  connected: '已连接',
  waitingForClient: '等待页面连接',
  clients: count => `${count} 个页面`,
  updates: count => `更新 ${count} 次`,
  lastFile: '最近',
  networkLabel: '网络',
  staticPreview: '静态预览，无热更新',
  devMode: '本地开发',
  previewMode: '本地预览',
  devHint: '按 Ctrl+C 停止 · 保存源码后自动热更新',
  previewHint: '按 Ctrl+C 停止 · 静态预览，无热更新',
}

/** 按语言解析标签，并用 `overrides` 覆盖任意字段；显式传入 undefined 的字段不会覆盖默认值。 */
export function resolveFooterLabels(
  locale: FooterLocale = 'en',
  overrides: Partial<FooterLabels> = {},
): FooterLabels {
  const base = locale === 'zh-CN'
    ? zhCNLabels
    : enLabels
  const result: FooterLabels = { ...base }
  for (const key of Object.keys(overrides) as Array<keyof FooterLabels>) {
    const value = overrides[key]
    if (value !== undefined) {
      // 通过重载赋值保持联合字段类型；键来自 FooterLabels 自身。
      Object.assign(result, { [key]: value })
    }
  }
  return result
}
