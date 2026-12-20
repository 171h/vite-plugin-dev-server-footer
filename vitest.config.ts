import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
    restoreMocks: true,
    // 真实 Vite 开发服务器集成用例需要启动服务与等待文件监听事件。
    testTimeout: 30_000,
    hookTimeout: 30_000,
  },
})
