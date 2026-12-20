# 贡献指南

感谢你愿意改进 `vite-plugin-dev-server-footer`！无论是缺陷修复、文档完善、兼容性验证还是新功能，都欢迎提交 Issue 或 Pull Request。

## 开始之前

- 请先阅读 [README](./README.md)、[使用指南](./docs/usage.md) 与 [开发指南](./docs/development.md)。
- 搜索现有 [Issues](https://github.com/171h/vite-plugin-dev-server-footer/issues) 与 PR，避免重复工作。
- 参与本项目即表示你同意保持尊重、建设性的沟通；请勿在公开 Issue 中披露安全漏洞或凭据（安全问题见 [SECURITY.md](./SECURITY.md)）。

## 开发环境

- Node.js `>=20.19.0`，推荐按 `.nvmrc` 使用 Node 24。
- pnpm `12.11.2`（`packageManager` 已声明，可用 Corepack 启用）。
- Git；Windows、macOS、Linux 均可。

```bash
pnpm install
pnpm lint
pnpm typecheck
pnpm test:run
pnpm build
pnpm check:package
```

`pnpm install` 会自动安装 `commit-msg` 钩子（若仓库中已有自定义钩子会跳过）。如未安装，可运行 `node scripts/install-git-hooks.mjs`。

## 分支与提交

- 从最新 `main` 创建分支：`feat/<描述>`、`fix/<描述>`、`docs/<描述>`、`test/<描述>`、`chore/<描述>`。
- 每个独立任务单独提交；提交信息遵循 [Conventional Commits](https://www.conventionalcommits.org/zh-hans/)，**subject 使用中文**，例如：

  ```text
  feat: 支持在状态栏追加自定义地址
  fix: 修正终端缩小后状态栏残留
  docs: 补充 Vite 兼容性说明
  ```

- 允许的 type：`feat`、`fix`、`perf`、`refactor`、`docs`、`test`、`ci`、`chore`。
- 需要正文时使用中文条目说明原因、影响范围与迁移方式。
- 可使用 `pnpm validate:commit-policy --ref HEAD` 校验最近的提交。

## Pull Request

- 标题同样遵循中文 Conventional Commits 规则。
- 按 `.github/PULL_REQUEST_TEMPLATE.md` 填写：变更说明、类型、验证结果与文档更新。
- 行为变更需要测试；公共 API、选项、默认值、兼容范围或行为边界变化时同步更新 `README.md` 与 `docs/`。
- 涉及 Vite 事件、地址同步、终端生命周期时，请说明是否运行过旧主版本的兼容校验（CI 会自动运行 Vite 5/6/7/8 矩阵）。
- 不要在 PR 或仓库中包含任何真实令牌、密钥、私有仓库代码、内部域名或本机绝对路径。
- 请保持改动聚焦；不相关的重构或格式化请单独提交。

## 测试与质量门槛

提交 PR 前请确保以下检查全部通过：

```bash
pnpm lint
pnpm typecheck
pnpm test:run
pnpm build
pnpm check:package
```

CI 还会运行：

- Node 20 / 22 / 24 测试矩阵；
- Vite 5.4 / 6.4 / 7.3 / 8.4 兼容矩阵（`scripts/compat-check.mjs`）。

## 报告缺陷

请提供：

- 包版本、Vite 版本、Node 版本与操作系统/终端（Windows Terminal、iTerm2、VS Code 终端等）；
- 最小复现的 `vite.config.ts` 与操作步骤；
- 实际输出与期望输出（注意移除任何敏感信息）；
- 是否在非 TTY、CI、`NO_COLOR`、`TERM=dumb` 或小终端中出现。

## 发布

版本、CHANGELOG、npm 与 GitHub Release 由维护者按 [docs/releasing.md](./docs/releasing.md) 执行。贡献者无需修改 `package.json` 版本或 `CHANGELOG.md`。
