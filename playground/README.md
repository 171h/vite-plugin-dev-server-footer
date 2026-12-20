# Footer Playground

一个最小 Vue 3 + Vite 演练场，用来实际观察 `vite-plugin-dev-server-footer` 的终端底部状态栏。

## 启动

在仓库根目录执行：

```bash
pnpm install
pnpm playground
```

`pnpm playground` 会先构建本地插件，再启动 playground 的 Vite 开发服务器，默认地址为 `http://127.0.0.1:5173/`。

请在交互式终端中运行。输出重定向到文件、设置了 `CI` 或 `TERM=dumb` 时，插件会隐藏状态栏。

## 可以观察什么

1. 启动后终端底部固定显示 5 行状态栏：应用标题、本地地址、额外文档地址、HMR 状态、页面数量、更新次数与基本信息。
2. 在浏览器打开页面并操作计数器和备注输入框，确认 Vue 3 页面正常工作。
3. 编辑 `src/demoContent.ts`、`src/App.vue` 或 `src/components/HmrCounter.vue` 并保存：浏览器热更新的同时，终端状态栏的更新次数递增，最近文件变为刚保存的源码文件。
4. 拖动终端高度或缩小窗口：行数不足 10 行时状态栏暂时隐藏，恢复后重新出现。
5. 在终端按 `Ctrl+C`：Vite 退出，底部状态栏被清除，滚动区域恢复，终端可以继续输入命令。

## 其他命令

```bash
# 仅构建 playground（先构建根插件，再执行 vue-tsc 与 vite build）
pnpm playground:build

# 构建并启动 vite preview，观察“静态预览，无热更新”状态栏
pnpm playground:preview

# 单独对 playground 做 Vue / TypeScript 类型检查
pnpm --filter footer-playground typecheck
```

配置位于 [`vite.config.ts`](./vite.config.ts)。示例开启了中文文案、额外文档地址、自定义标签与 `includeNetworkUrls`；使用 `pnpm --filter footer-playground dev --host 0.0.0.0` 启动时可同时看到局域网地址。
