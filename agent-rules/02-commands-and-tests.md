---
alwaysApply: true
---
# 命令与测试

## 常用命令

```bash
npm run typecheck   # tsc --noEmit
npm test            # vitest run
node src/cli.ts pack <namespace> [--target <dir>] [--force]
node src/cli.ts validate pack <path>
node src/cli.ts --help
```

- 退出码约定：`0` 通过；`2` 校验失败；`1` 用法或内部错误。
- 本地运行依赖 Node >= 22.18（直接运行 TS，无需编译）。

## 测试要求

- `npm test` 必须覆盖：
  - pack 生成四层骨架，且生成结果通过 `validate pack` 自校验。
  - validate kalan fixture 通过（`..\content\packs\kalan`，可用 `KALAN_PACK_PATH` 覆盖）。
  - 故意错误失败：缺 front-matter、错误 type、脚本片段（shebang/`<script>`/代码块）、绝对路径、外部 include/URL、namespace 不一致、重复 id、文件名与 id 不符、refs 路径、未知目录。
- content 仓库只读作为校验 fixture，不得修改。

## 完成前必跑

```bash
npm run typecheck
npm test
node src/cli.ts validate pack E:/workspace/proj/agentwork/content/packs/kalan
```
