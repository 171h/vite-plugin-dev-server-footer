import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vite'
import { devServerFooter } from 'vite-plugin-dev-server-footer'

export default defineConfig({
  plugins: [
    vue(),
    devServerFooter({
      locale: 'zh-CN',
      includeNetworkUrls: true,
      endpoints: [
        { label: '插件文档', url: 'https://github.com/171h/vite-plugin-dev-server-footer' },
      ],
      info: ['编辑 src 下的文件，观察热更新次数与最近文件'],
      labels: {
        clients: count => `${count} 个页面`,
        updates: count => `${count} 次更新`,
      },
    }),
  ],
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: false,
  },
  preview: {
    host: '127.0.0.1',
    port: 4173,
    strictPort: false,
  },
})
