// 文件说明：内置文案与覆盖合并测试：验证中英文默认值、局部覆盖与显式 undefined 不覆盖默认值。

import { describe, expect, it } from 'vitest'
import { enLabels, resolveFooterLabels, zhCNLabels } from './labels'

describe('resolveFooterLabels', () => {
  it('默认返回英文文案，可切换简体中文', () => {
    expect(resolveFooterLabels()).toEqual(enLabels)
    expect(resolveFooterLabels('en')).toEqual(enLabels)
    expect(resolveFooterLabels('zh-CN')).toEqual(zhCNLabels)
    expect(zhCNLabels.addressLabel).toBe('本地地址')
    expect(zhCNLabels.clients(2)).toBe('2 个页面')
    expect(enLabels.clients(1)).toBe('1 client')
    expect(enLabels.clients(2)).toBe('2 clients')
  })

  it('局部覆盖只替换指定字段，其余字段保持所选语言', () => {
    const labels = resolveFooterLabels('zh-CN', {
      addressLabel: '访问地址',
      clients: count => `${count} 个浏览器`,
    })
    expect(labels.addressLabel).toBe('访问地址')
    expect(labels.clients(1)).toBe('1 个浏览器')
    expect(labels.hotReloadLabel).toBe('热更新')
    expect(labels.updates(3)).toBe('更新 3 次')
  })

  it('显式传入 undefined 的字段不会覆盖默认值', () => {
    const overrides: Record<string, unknown> = { addressLabel: undefined, devHint: undefined }
    const labels = resolveFooterLabels('en', overrides as Partial<typeof enLabels>)
    expect(labels.addressLabel).toBe('Local URL')
    expect(labels.devHint).toBe(enLabels.devHint)
  })
})
