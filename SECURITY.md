# 安全策略

## 支持的版本

安全修复仅针对最新发布的次版本/补丁版本；请优先升级到 npm 上的最新版本。

## 报告漏洞

请通过 GitHub 仓库的 [Security Advisories](https://github.com/171h/vite-plugin-dev-server-footer/security/advisories/new) 私密报告，不要在公开 Issue 中披露漏洞细节或任何凭据。

报告时请尽量包含：

- 受影响的版本与 Vite、Node.js 版本；
- 复现步骤或最小复现仓库；
- 影响范围与可能的修复方向。

## 安全边界

- 本插件只读取 Vite 服务器配置、监听地址与源码变更事件，不读取业务环境变量、数据库或密钥文件。
- 状态栏只输出地址、项目名/版本、模式、热更新状态以及使用方通过 `info` / `endpoints` / `title` 显式提供的内容；不会读取或打印进程环境变量。
- 发布流程在 GitHub Actions 中使用仓库 Secret `NPM_TOKEN`（开启 npm provenance），或由维护者在本地登录 npm 后发布；仓库不保存任何 npm 凭据或发布令牌。
