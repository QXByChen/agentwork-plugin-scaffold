# agentwork-plugin-scaffold 设计规格（第一版）

> 本文件为 scaffold 仓库内快照，仓库内开发以本文件为准。

> 状态：设计规格，供后续实现会话执行。
> 仓库：`QXByChen/agentwork-plugin-scaffold`，仓库根目录：本仓库。

## 一、定位

脚手架生成器，负责生成两类仓库模板并提供校验工具：

1. **规则插件仓库**：`agentwork-plugin-*`（代码 + 测试）。
2. **内容包仓库/目录**：按 `content-policy.md` 与 `content-format.md` 生成四层结构（本仓库目前只生成总仓内的单个 pack 目录，或独立 pack 仓库）。

不发布 npm；本地用 Node 直接运行 `src/cli.ts`。

## 二、命令接口

```bash
# 生成插件仓库
node src/cli.ts plugin <name>

# 在内容总仓内生成一个新 pack（如 kalan）
node src/cli.ts pack <namespace>

# 校验插件仓库
node src/cli.ts validate plugin <path>

# 校验内容包目录
node src/cli.ts validate pack <path>
```

## 三、插件仓库模板生成物

```
agentwork-plugin-<name>/
├── package.json              # name: agentwork-plugin-<name>，type: module
├── cordis.yml                # 插件行示例
├── tsconfig.json
├── vitest.config.ts
├── README.md / README.zh.md
├── AGENTS.md
├── src/
│   ├── index.ts              # apply(ctx)：注册事件/reducer/guard/工具
│   ├── contracts.ts          # 本插件事件类型、payload schema
│   ├── rules.ts              # 规则 guard/reducer（返回候选，不写 canonical）
│   └── tools.ts              # 可选模型面工具
└── tests/
    ├── unit/
    ├── contract/
    └── fixtures/
```

模板约束（生成物必须满足）：
- `package.json` 的 `name` 以 `agentwork-plugin-` 开头。
- `cordis.yml` 中的插件行必须显式声明 realm，和 worldforge preset 的 `rp-runtime` 用法一致。
- `src/index.ts` 只使用 Cordis 插件 seam；不得 import DSH 内部模块。
- 规则代码不得硬编码世界内容；世界数据通过内容包 rule-data 传入。
- 插件不得注册 canonical writer；只返回候选事件、reducer、guard 和工具。

## 四、内容包模板生成物

```
<namespace>/
├── pack.yaml
├── source/
│   ├── world/overview.md
│   ├── scenes/example-scene.md
│   ├── characters/example-npc.md
│   ├── rules/example-rules.yaml
│   └── styles/default-prose.yaml
├── compiled/                 # 不提交，可重建
├── reviewed/
│   └── README.md
└── candidates/
    └── README.md
```

模板约束：
- 所有 `source/` 文件格式符合 `content-format.md`。
- `pack.yaml` 的 `namespace` 与目录名一致。
- 不生成任何可执行代码。

## 五、validate 校验项

插件仓库：
1. 目录/包名符合 `agentwork-plugin-*`。
2. `package.json`、`cordis.yml`、`tsconfig.json` 存在且字段正确。
3. 源码不 import DSH 内部路径。
4. 规则代码不包含世界内容硬编码（基础检查：源文件不出现 `kalan` 等世界专名，可配置）。
5. 测试可运行；README 双语存在。

内容包：
1. 目录结构与 `pack.yaml` namespace 一致。
2. `source/` 文件 front-matter 通过对应 schema。
3. 无脚本/绝对路径/外部 include。
4. `compiled/` 可由 `source/` 重建且 hash 一致（M2 后启用）。
5. `reviewed/` 文件带 `reviewStatus: approved` 与 content hash。

## 六、实现顺序（后续执行会话）

1. 先做 `pack` 模板与 `validate pack`：M2 内容加载器依赖。
2. 再做 `plugin` 模板与 `validate plugin`：等第一个规则插件（制卡规则）设计时同步完善。
3. 最后接 M4 的审阅 promote 工具链。

## 七、不做什么

- 不发布 npm；不生成 CI 配置；不做图形界面。
- 不自动安装/激活插件；只生成模板和校验。
- 不在模板中内置任何世界内容。

## 八、仓库独立化要求（2026-08-15 新增）

- 原则：`scaffold/` 仓库必须自包含，不依赖 `planning/` 路径或文档；开发阶段仍由 `planning/` 管理路线、任务与验收，但 scaffold 仓库内的 README / AGENTS / agent-rules 不得把 planning 文档作为前置必读。
- 落地方式：
  1. `scaffold/docs/scaffold-design.md`：本设计规格的仓库内快照。
  2. `scaffold/docs/content-format.md`：内容包格式仓库内快照，作为 scaffold 内置 schema 与校验规则的仓库内权威。
  3. `scaffold/README.md` 的“设计文档”改为指向 `docs/`，不引用 planning 路径。
  4. `scaffold/AGENTS.md` 去掉“从 planning 复制”的临时措辞，只作仓库内入口。
  5. `scaffold/agent-rules/*` 删除 planning 必读清单与机器绝对路径，改用仓库内相对路径与 `KALAN_PACK_PATH` 环境变量。
- 同步规则：开发阶段 planning 侧 `scaffold-design.md` / `content-format.md` 仍是管理源头；若与 `scaffold/docs/` 快照不一致，以 planning 最新批准版为准，并触发同步任务更新 scaffold 快照。
