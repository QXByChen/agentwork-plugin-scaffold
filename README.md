# agentwork-plugin-scaffold

worldforge 插件与内容包脚手架生成器。提供两类仓库模板（`pack` 内容包、`plugin` 规则插件）与校验工具（`validate pack` / `validate plugin` / `validate reviewed`），以及 `source → compiled → reviewed` 的审阅 promote 工具链（`compile` / `promote` / `candidates adopt`）。

## 环境要求

- Node.js >= 22.18（直接运行 TypeScript，自带 type stripping，无需编译）
- 本地安装依赖：`npm install`

## 安装

```bash
npm install
```

## 命令

### 1. 生成内容包骨架

```bash
node src/cli.ts pack <namespace> [--target <dir>] [--force]
```

在 `<dir>/packs/<namespace>/` 生成四层结构骨架（`<dir>` 默认当前目录，可在内容总仓根目录直接运行）：

```
packs/<namespace>/
├── pack.yaml              # 包清单（namespace 与目录名一致）
├── source/                # 人写源（md/yaml）
│   ├── world/overview.md
│   ├── scenes/example-scene.md
│   ├── characters/example-npc.md
│   ├── rules/example-rules.yaml
│   └── styles/default-prose.yaml
├── compiled/              # 生成产物（不提交，可重建）
├── reviewed/              # 审定快照（README 说明）
└── candidates/            # 回写候选（README 说明）
```

示例：

```bash
# 在内容总仓根目录生成 kalan
cd ../content
node ../scaffold/src/cli.ts pack kalan

# 指定目标目录
node src/cli.ts pack kalan --target ../content
```

生成的骨架本身即通过 `validate pack`。

### 2. 校验内容包

```bash
node src/cli.ts validate pack <path>
```

按 `docs/content-format.md` 校验：

1. **目录结构**：`pack.yaml` + `source/` 必备；顶层只允许 `pack.yaml / source / compiled / reviewed / candidates`；`source/` 下只允许 `world / regions / factions / scenes / characters / rules / styles`，不允许散放文件。
2. **pack.yaml**：字段与内置 schema（`schemas/pack.yaml.json`）一致；`namespace` 与目录名一致且匹配 `^[a-z][a-z0-9-]{1,31}$`。
3. **source 文件**：`.md` 必须有 YAML front-matter；`.yaml/.yml` 为纯 YAML 映射；通用字段（id/type/schemaVersion/status/provenance/updated 等）与类型专属字段按对应 schema 校验（world/region/faction/scene/character/rule-data/style-profile）；`type` 与所在目录一致；文件名与 `id` 末段一致；`id` 以 `<namespace>/` 开头且全包唯一；`refs` 只允许内部 id。
4. **reviewed 快照**：`reviewed/snapshots/*.json` 按信封结构校验——`schemaVersion: "1"` + `snapshot` + `contentHash`（对 snapshot 重算一致）、`reviewStatus: approved`、provenance 完整、sceneId 由 `deriveSceneId(namespace, sceneVersion)` 派生、actorProfiles 结构合法（详见「审阅 promote 工具链」）。
5. **禁止内容**：source / reviewed / candidates 内不允许可执行脚本（shebang、`<script>`、`javascript:`、事件处理器）、Markdown 代码块（包级 `README*.md` 说明文档除外）、import/require 语句、绝对路径（Windows `C:\…`、`/…`）、外部 include 指令（`!include`、`#include`、`{% include` 等）与外部 URL。

退出码：`0` 通过；`2` 校验失败（存在错误）；`1` 用法/内部错误。

示例：

```bash
node src/cli.ts validate pack ../content/packs/kalan-test-fixture
```

### 3. 生成插件仓库

```bash
node src/cli.ts plugin <name> [--target <dir>] [--force]
```

在 `<dir>/agentwork-plugin-<name>/` 生成规则插件仓库模板（`<dir>` 默认当前目录）。模板遵循插件契约：只返回候选事件/reducer/guard/工具，不注册 canonical writer；规则代码与数据分离，不硬编码世界内容；只依赖 Cordis seam（`@deepseek-ai/cordis`）与 SDK seam（`@deepseek-ai/dsh-agent-rp-*`）。

```
agentwork-plugin-<name>/
├── package.json / cordis.yml / tsconfig.json / vitest.config.ts
├── README.md / README.zh.md / AGENTS.md
├── src/
│   ├── index.ts              # apply(ctx)：Cordis 插件入口
│   ├── contracts.ts          # 本插件事件类型、payload schema
│   ├── rules.ts              # 规则 guard/reducer（返回候选，不写 canonical）
│   └── tools.ts              # 可选模型面工具
└── tests/
    ├── unit/ / contract/ / fixtures/
```

`cordis.yml` 中的插件行显式声明 realm（`rp-runtime` 组 + `isolate`），与 worldforge preset 的 `rp-runtime` 用法一致。生成的骨架本身即通过 `validate plugin`，其测试可在未安装依赖时用 scaffold 的 vitest 直接运行。

### 4. 校验插件仓库

```bash
node src/cli.ts validate plugin <path> [--run-tests] [--world-names a,b]
```

按 `docs/scaffold-design.md` 第五节校验：

1. **目录/包名**：符合 `agentwork-plugin-*`。
2. **配置文件**：`package.json`（name 合法、`type: module`、scripts.typecheck/test 非空）、`cordis.yml`（插件行显式声明 isolate realm 且引用包名）、`tsconfig.json` 存在且字段正确。
3. **import 检查**：源码（src/ 与 tests/）不得 import DSH 内部模块（`@deepseek-ai/dsh-*`，SDK seam `@deepseek-ai/dsh-agent-rp-*` 除外）、不得 import 含 `worldforge` 的路径或绝对路径。
4. **世界内容硬编码**：代码中不出现世界专名（默认 `kalan`，可用 `--world-names` 覆盖；规则数据应来自内容包 rule-data）。
5. **canonical writer**：代码中不出现 canonical writer 注册/写入标识（启发式）。
6. **测试可运行**：`tests/unit` 与 `tests/contract` 各有至少一个 `*.test.ts`、`vitest.config.ts` 存在、`scripts.test` 存在；`--run-tests` 时实际运行 `npm test`（需插件目录已 `npm install`）。
7. **README 双语**：`README.md` 与 `README.zh.md` 均存在且非空。

### 5. 审阅 promote 工具链

```bash
node src/cli.ts compile <path>
node src/cli.ts promote <path> [--scene <name>] [--force]
node src/cli.ts validate reviewed <path>
```

四层流转 `source → compiled → reviewed`：

- **compile**：先整体校验 source（复用 `validate pack`，跳过 reviewed），再确定性重建 `compiled/`——scene → SceneSnapshot JSON（`sceneId` 由 `deriveSceneId(namespace, sceneVersion)` 派生、`reviewStatus: pending`、`actorProfiles` 由 `source/characters/` 按 actor 契约生成）、character → ActorTemplate JSON、rule-data → 规则数据 JSON（front-matter 字段 + `rules` + `data` 参数表，`data` 存在时原样投影）、style-profile → 文风 JSON；world/region/faction 无机器形态，跳过。相同 source 永远得到相同 compiled（可重建、可比较）。
  - `actorProfiles`：对 scene `fixedNpcRefs` 中每个 `npcRef`，按 `actorRef` 找到 `source/characters/` 对应文档，生成 `ActorCognitionProfile`（`identity{name, role, publicDescription}`、`cognition{knowledge, goals, relationships, privateState, publicState, secrets}`；`publicState` 缺省编译为 `state`）。`identity` / `goals` / `privateState` / `secrets` 任一缺失时不生成该 profile，并在编译报告列出缺失字段清单（内容作者补充 front-matter 后重新 compile，不猜正文）；`npcRef` 无对应 character 文档时警告。character front-matter 的审定档案字段定义见 `docs/content-format.md` 3.3。
- **promote**：读 `compiled/scenes/*.json`，结构校验（sceneId 派生一致、namespace 一致、provenance 完整、无禁止内容）后置 `reviewStatus: approved`，生成信封 `{ schemaVersion: "1", snapshot, contentHash }` 写入 `reviewed/snapshots/<namespace>-scene-<name>-<version>.json`。`contentHash` 对 snapshot 对象计算（键排序 + sha256，与 worldforge `computeStateHash` 一致），且不得放入 snapshot 内部。默认拒绝覆盖已存在的审定快照（保护已审阅内容），`--force` 才覆盖；`--scene` 只 promote 指定场景。
- **validate reviewed**：校验 `reviewed/snapshots/*.json` 信封——结构、contentHash 重算、`reviewStatus: approved`、provenance 完整（sourceVersion + exclusions）、sceneId 派生一致、namespace 与 pack.yaml 一致、actorProfiles 结构合法且键 ∈ fixedNpcRefs、sceneId 全包唯一。不满足即 fail closed（与 worldforge 加载器口径一致）。

`compile` / `promote` 会写 `compiled/` 与 `reviewed/`，验收时请对 kalan-test-fixture 的**临时副本**运行（content 仓库只读，不得直接写入）。

### 6. 候选审阅

```bash
node src/cli.ts candidates list <path>
node src/cli.ts candidates adopt <path> <candidate> [--target <source-rel>]
```

- **list**：列出 `candidates/` 下的待审阅候选（含 evidence 摘要）。
- **adopt**：把候选 adopt 到 `source/` 目标文档（`--target` 必须是以 `source/` 开头的相对路径）。要求候选带非空 `evidence` 引用（无证据不 adopt，fail closed）；写入后整包复验 `validate pack`，失败自动回滚；成功后候选归档到 `candidates/adopted/<date>/`。
- edit / reject 尚未实现（当前仅 adopt 路径）。

### 7. 帮助

```bash
node src/cli.ts --help
```

## 内置 schema

`schemas/` 下为手写 JSON Schema（draft-07），运行时由 `src/core/schema.ts` 加载并用 ajv 校验：

| 文件 | 用途 |
|---|---|
| `pack.yaml.json` | 包清单 |
| `world.json` / `region.json` / `faction.json` / `scene.json` / `character.json` | 文字类 source 文档 |
| `rule-data.json` / `style-profile.json` | 纯 YAML 数据文档 |

## 仓库分区

| 路径 | 职责 |
|---|---|
| `src/cli.ts` | CLI 入口：命令分派、帮助、直接运行判断 |
| `src/commands/pack.ts` | `pack <namespace>` 参数解析与生成 |
| `src/commands/plugin.ts` | `plugin <name>` 参数解析与生成 |
| `src/commands/validate-pack.ts` | `validate pack <path>` 命令封装 |
| `src/commands/validate-plugin.ts` | `validate plugin <path>` 命令封装 |
| `src/commands/validate-reviewed.ts` | `validate reviewed <path>` 命令封装 |
| `src/commands/compile.ts` | `compile <path>` 命令封装 |
| `src/commands/promote.ts` | `promote <path>` 命令封装（信封生成） |
| `src/commands/candidates.ts` | `candidates list/adopt` 命令 |
| `src/core/constants.ts` | namespace/id/插件名规则、目录→type 映射、世界专名默认值 |
| `src/core/forbidden.ts` | 禁止内容扫描（脚本/绝对路径/外部 include） |
| `src/core/hash.ts` | contentHash / stableId / deriveSceneId（与 worldforge 算法一致） |
| `src/core/compile.ts` | source → compiled 确定性投影 |
| `src/core/repo.ts` | 仓库内路径解析 |
| `src/core/schema.ts` | ajv 加载与校验 |
| `src/core/yaml.ts` | front-matter 拆分、UTF-8 读取 |
| `src/validate/pack.ts` | 内容包校验器（可编程调用） |
| `src/validate/plugin.ts` | 插件仓库校验器（可编程调用） |
| `src/validate/reviewed.ts` | reviewed 信封校验器（可编程调用） |
| `schemas/` | 内置 JSON Schema（8 个） |
| `templates/pack/` | pack 骨架模板（{{namespace}}/{{today}} 占位符） |
| `templates/plugin/` | 插件仓库模板（{{name}} 占位符） |
| `tests/` | vitest 测试 |

## 内容包分类速览

| source 目录 | type | 文件格式 | 说明 |
|---|---|---|---|
| `world/` | `world` | Markdown + front-matter | 世界总览 |
| `regions/` | `region` | Markdown + front-matter | 区域 |
| `factions/` | `faction` | Markdown + front-matter | 势力 |
| `scenes/` | `scene` | Markdown + front-matter | 场景 |
| `characters/` | `character` | Markdown + front-matter | 角色 |
| `rules/` | `rule-data` | 纯 YAML | 规则数据 |
| `styles/` | `style-profile` | 纯 YAML | 文风配置 |

字段、front-matter 与 schema 以 `docs/content-format.md` 为唯一权威。

## 测试

```bash
npm run typecheck   # tsc --noEmit
npm test            # vitest run
```

测试覆盖：

- `pack` 生成四层骨架、参数解析、生成结果自校验通过。
- `validate pack` 对 content 仓库的 `packs/kalan-test-fixture`（测试夹具包）通过（默认路径 `../content/packs/kalan-test-fixture`，可用 `KALAN_PACK_PATH` 环境变量覆盖），含 reviewed 信封校验。
- 故意错误必须失败：缺 front-matter、错误 type、脚本片段（`<script>`/shebang/代码块）、绝对路径、外部 include、外部 URL、namespace 不一致、重复 id、文件名与 id 不符、refs 路径、未知目录。
- `plugin` 生成完整模板、占位符替换、生成结果通过 `validate plugin` 自校验。
- `validate plugin` 反例矩阵：目录/包名、package.json 字段、cordis.yml realm、tsconfig/vitest.config 缺失、DSH 内部 import、世界专名（含 `--world-names` 可配置）、canonical writer 标识、README 双语、tests 结构。
- `compile` 对 kalan-test-fixture 编译成功、场景快照结构（sceneId 派生/pending provenance/populationTemplates 转 map）、编译幂等、source 错误时不写任何文件；rule-data 的 `data` 参数表随 `rules` 一同投影（无 `data` 行为不变，`data` 非对象 fail-closed）；character 缺审定档案字段时 warn 列出缺失清单；已含审定档案字段的 source compile 产物 actorProfiles 与审定快照语义一致。
- `promote` 默认保护已有审定快照、`--force` 覆盖、信封 contentHash 与重算一致、`--scene` 过滤。
- `validate reviewed` 反例矩阵：contentHash 不匹配、reviewStatus 非 approved、provenance 缺失、sceneId 派生不一致、重复 sceneId、缺 snapshot、actorProfiles 越界。
- `candidates adopt` 成功路径（写入/归档/复验）、无 evidence 拒绝、目录外拒绝、target 逃逸拒绝、校验失败回滚。
- CLI 冒烟：以真实进程运行全部命令，验证退出码与输出。

## 目录

```
src/
├── cli.ts                # 命令入口（直接运行，测试 import 时不触发 main）
├── commands/
│   ├── pack.ts           # pack <namespace>
│   ├── plugin.ts         # plugin <name>
│   ├── validate-pack.ts  # validate pack <path>
│   ├── validate-plugin.ts# validate plugin <path>
│   ├── validate-reviewed.ts # validate reviewed <path>
│   ├── compile.ts        # compile <path>
│   ├── promote.ts        # promote <path>
│   └── candidates.ts     # candidates list/adopt
├── core/
│   ├── constants.ts      # namespace/id/插件名规则、目录→type 映射
│   ├── forbidden.ts      # 禁止内容扫描（脚本/绝对路径/外部 include）
│   ├── hash.ts           # contentHash / deriveSceneId（与 worldforge 一致）
│   ├── compile.ts        # source → compiled 确定性投影
│   ├── repo.ts           # 仓库路径解析
│   ├── schema.ts         # ajv 加载与校验
│   └── yaml.ts           # front-matter 拆分、UTF-8 读取
└── validate/
    ├── pack.ts           # 内容包校验器（可编程调用）
    ├── plugin.ts         # 插件仓库校验器（可编程调用）
    └── reviewed.ts       # reviewed 信封校验器（可编程调用）
schemas/                  # 内置 JSON Schema（8 个）
templates/pack/           # pack 骨架模板（{{namespace}}/{{today}} 占位符）
templates/plugin/         # 插件仓库模板（{{name}} 占位符）
tests/                    # vitest 测试
```

## 设计文档

- docs/scaffold-design.md（仓库内设计规格）
- docs/content-format.md（仓库内内容格式与 schema 权威）