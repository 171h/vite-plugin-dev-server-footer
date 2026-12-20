// 文件说明：包入口：导出默认/命名插件、状态栏文本渲染器、内置中英文标签与公共类型。

export { buildFooterLines, displayWidth, FOOTER_HEIGHT } from './footer'
export { enLabels, resolveFooterLabels, zhCNLabels } from './labels'
export { devServerFooter as default, devServerFooter } from './plugin'
export type {
  DevServerFooterOptions,
  FooterContext,
  FooterEndpoint,
  FooterHotReload,
  FooterHotState,
  FooterLabels,
  FooterLocale,
  FooterOutput,
  FooterRenderOptions,
  FooterStatus,
} from './types'
