# agentwork-plugin-scaffold

worldforge 插件与内容包脚手架生成器。第一版实现 `pack` 模板生成与 `validate pack` 校验；`plugin` 相关命令按 `scaffold-design.md` 的实现顺序留待后续版本。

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
4. **禁止内容**：source / reviewed / candidates 内不允许可执行脚本（shebang、`<script>`、`javascript:`、事件处理器）、Markdown 代码块、import/require 语句、绝对路径（Windows `C:\…`、`/…`）、外部 include 指令（`!include`、`#include`、`{% include` 等）与外部 URL。

退出码：`0` 通过；`2` 校验失败（存在错误）；`1` 用法/内部错误。

示例：

```bash
node src/cli.ts validate pack ../content/packs/kalan
```

### 3. 帮助

```bash
node src/cli.ts --help
```

`plugin` / `validate plugin` 尚未实现，调用会给出提示并返回非零退出码。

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
| `src/commands/validate-pack.ts` | `validate pack <path>` 命令封装 |
| `src/core/constants.ts` | namespace/id 规则、目录→type 映射 |
| `src/core/forbidden.ts` | 禁止内容扫描（脚本/绝对路径/外部 include） |
| `src/core/repo.ts` | 仓库内路径解析 |
| `src/core/schema.ts` | ajv 加载与校验 |
| `src/core/yaml.ts` | front-matter 拆分、UTF-8 读取 |
| `src/validate/pack.ts` | 内容包校验器（可编程调用） |
| `schemas/` | 内置 JSON Schema（8 个） |
| `templates/pack/` | pack 骨架模板（{{namespace}}/{{today}} 占位符） |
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
- `validate pack` 对 content 仓库的 `packs/kalan` fixture 通过（可用 `KALAN_PACK_PATH` 环境变量覆盖 fixture 路径）。
- 故意错误必须失败：缺 front-matter、错误 type、脚本片段（`<script>`/shebang/代码块）、绝对路径、外部 include、外部 URL、namespace 不一致、重复 id、文件名与 id 不符、refs 路径、未知目录。
- CLI 冒烟：以真实进程运行 `node src/cli.ts pack / validate pack`，验证退出码与输出。

## 目录

```
src/
├── cli.ts                # 命令入口（直接运行，测试 import 时不触发 main）
├── commands/
│   ├── pack.ts           # pack <namespace>
│   └── validate-pack.ts  # validate pack <path>
├── core/
│   ├── constants.ts      # namespace/id 规则、目录→type 映射
│   ├── forbidden.ts      # 禁止内容扫描（脚本/绝对路径/外部 include）
│   ├── repo.ts           # 仓库路径解析
│   ├── schema.ts         # ajv 加载与校验
│   └── yaml.ts           # front-matter 拆分、UTF-8 读取
└── validate/pack.ts      # 内容包校验器（可编程调用）
schemas/                  # 内置 JSON Schema（8 个）
templates/pack/           # pack 骨架模板（{{namespace}}/{{today}} 占位符）
tests/                    # vitest 测试
```

## 设计文档

- docs/scaffold-design.md（仓库内设计规格）
- docs/content-format.md（仓库内内容格式与 schema 权威）
