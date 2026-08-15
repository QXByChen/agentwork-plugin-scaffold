# agentwork-plugin-{{name}} 会话提示词入口

规则插件仓库：规则代码与数据分离，不硬编码世界内容；只返回候选事件、
reducer、guard 与工具，不注册 canonical writer；不 import DSH 内部模块
（只允许 Cordis seam 与 SDK seam）。

## 常用命令

```bash
npm install
npm run typecheck
npm test
node <scaffold 仓库>/src/cli.ts validate plugin .
```

## 提交

默认不提交、不推送；只有用户明确要求时才 `git add/commit`。
