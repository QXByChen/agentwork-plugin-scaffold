# agentwork-plugin-{{name}}

由 `agentwork-plugin-scaffold` 生成的内容无关 worldforge 规则插件骨架。

## 契约

- 只注册候选事件、reducer、guard 与工具——绝不注册 canonical writer；canonical 状态只能由 GM 结算流程生效。
- 规则代码与规则数据分离：世界内容经内容包 `rule-data` 传入，绝不在本仓库代码中硬编码。
- 只 import Cordis seam（`@deepseek-ai/cordis`）与 SDK seam（`@deepseek-ai/dsh-agent-rp-*`）；不 import DSH 内部模块。
- 规则判定必须携带证据引用；无证据不判定。
- SDK 注册 seam 在世界forge M4 SDK 契约落地前为占位；下方工具定义与规则函数签名保持不变。

## 目录

| 路径 | 职责 |
|---|---|
| `src/index.ts` | Cordis 插件入口 `apply(ctx)` |
| `src/contracts.ts` | 本插件事件类型与 payload schema |
| `src/rules.ts` | 规则 guard/reducer（返回候选） |
| `src/tools.ts` | 可选模型面工具 |
| `tests/unit/` | 单元测试 |
| `tests/contract/` | 契约测试 |
| `tests/fixtures/` | 示例 rule-data 与 payload 夹具 |
| `cordis.yml` | 插件行示例（显式声明 `rp-runtime` realm） |

## 开发

```bash
npm install
npm run typecheck
npm test
```

## 校验

```bash
node <scaffold 仓库>/src/cli.ts validate plugin .
```

`validate plugin` 检查：目录/包名、必需配置文件、禁止的 DSH 内部 import、世界专名硬编码、canonical writer 标识、双语 README。

## 集成

把 `cordis.yml` 中的插件行合并进 worldforge `agent-rp` preset 的 `rp-runtime` 组 `config` 列表（本地开发用 `path`，发布后用 `name`）。规则数据取自 `pack.yaml` dependencies 声明的内容包 `rule-data` 文档。
