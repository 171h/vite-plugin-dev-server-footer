export interface FeatureCard {
  badge: string
  title: string
  description: string
}

export const demoMessage = '这段文案来自 src/demoContent.ts。把它改一改再保存，页面会热更新，终端底部状态栏里的更新次数与最近文件也会同步变化。'

export const tips = [
  '保存任意 src 下的文件，观察终端底部“热更新”一行的变化。',
  '点击页面上的按钮后修改本页模板，看看 Vue 是否保留了当前状态。',
  '在终端按 Ctrl+C，确认底部 5 行状态栏被清除并且滚动区域恢复。',
]

export const features: FeatureCard[] = [
  {
    badge: '01',
    title: '固定底部 5 行',
    description: '日志在上方滚动，状态栏始终固定在终端最底部，不遮住开发服务器输出。',
  },
  {
    badge: '02',
    title: '真实开发地址',
    description: '从 Vite 的实际监听结果读取地址；端口变化、随机端口和预览模式都能正确显示。',
  },
  {
    badge: '03',
    title: 'HMR 实时统计',
    description: '页面连接数、热更新次数与最近更新的源文件，会随着你的保存操作即时刷新。',
  },
  {
    badge: '04',
    title: '安全的终端清理',
    description: '关闭服务器、按 Ctrl+C 或进程退出时清除状态栏，把滚动区域和光标状态还给终端。',
  },
]
