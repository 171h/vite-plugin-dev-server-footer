import { defineConfig } from 'tsdown'

export default defineConfig({
  entry: ['src/index.ts'],
  format: 'esm',
  platform: 'node',
  target: 'node20',
  // 包为 ESM（"type": "module"），输出常规 .js/.d.ts 后缀，保持 exports 与类型声明一致。
  fixedExtension: false,
  dts: true,
  sourcemap: true,
  clean: true,
})
