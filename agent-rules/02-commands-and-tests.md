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

- 本地运行依赖 Node >= 22.18（直接运行 TS，无需编译）。

### 命令参数

| 命令 | 参数 | 说明 |
|---|---|---|
| `pack <namespace>` | `--target <dir>` | 生成基目录，默认当前目录；产物为 `<dir>/packs/<namespace>/` |
| | `--force` | 目标目录已存在时覆盖 |
| `validate pack <path>` | 位置参数 `<path>` | 待校验内容包目录 |
| `--help` / `-h` | — | 打印帮助 |

### 退出码

| 码 | 含义 |
|---|---|
| `0` | 通过（或帮助信息） |
| `1` | 用法错误或内部错误 |
| `2` | 校验失败（存在 error 级问题） |

## 测试要求

### 测试分类

| 分类 | 覆盖内容 |
|---|---|
| 生成与自校验 | `pack` 生成四层骨架，且生成结果通过 `validate pack` 自校验 |
| 正向 fixture | `validate pack` 对 content 仓库 `packs/kalan` fixture 通过（默认 `..\content\packs\kalan`，可用 `KALAN_PACK_PATH` 覆盖） |
| 反例矩阵 | 缺 front-matter、错误 type、脚本片段（shebang/`<script>`/代码块）、绝对路径、外部 include/URL、namespace 不一致、重复 id、文件名与 id 不符、refs 路径、未知目录 |
| CLI 冒烟 | 真实进程运行 `node src/cli.ts pack / validate pack`，验证退出码与输出 |

- content 仓库只读作为校验 fixture，不得修改。

## 完成前必跑

```bash
npm run typecheck
npm test
node src/cli.ts validate pack ..\content\packs\kalan
```
