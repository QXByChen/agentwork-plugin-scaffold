---
alwaysApply: true
---
# 项目基本概念

你在 agentwork-plugin-scaffold 仓库根目录工作。

## 定位

- 脚手架生成器：生成 worldforge 规则插件仓库模板（`plugin`）与内容包骨架（`pack`），并提供校验工具（`validate pack` / `validate plugin` / `validate reviewed`）与审阅 promote 工具链（`compile` / `promote` / `candidates adopt`）。
- 不发布 npm，不做图形界面，不生成 CI，不在模板中内置任何世界内容。
- 审阅四层流转：`source/`（人写）→ `compile` → `compiled/`（机器读，可重建；SceneSnapshot 含由 `source/characters/` 生成的 actorProfiles）→ 人工审阅 → `promote` → `reviewed/`（运行时唯一读取，信封带 contentHash 与 reviewStatus: approved）；游戏导出只写 `candidates/<date>/`，经 `candidates adopt` 回到 source。

## 目录结构

```
src/
├── cli.ts                 # 命令入口
├── commands/              # pack / plugin / validate-* / compile / promote / candidates 命令
├── core/                  # constants / forbidden / hash / compile / repo / schema / yaml
└── validate/              # pack / plugin / reviewed 校验器（可编程调用）
schemas/                   # 内置 JSON Schema（pack + 7 类 source）
templates/pack/            # pack 骨架模板
templates/plugin/          # 插件仓库模板
tests/                     # vitest 测试
```

## 仓库分区

| 路径 | 职责 |
|---|---|
| `src/cli.ts` | CLI 入口：命令分派、帮助、直接运行判断 |
| `src/commands/` | `pack` / `plugin` / `validate-pack` / `validate-plugin` / `validate-reviewed` / `compile` / `promote` / `candidates` 命令实现 |
| `src/core/constants.ts` | namespace/id/插件名规则、目录→type 映射、世界专名默认值 |
| `src/core/forbidden.ts` | 禁止内容扫描（支持 README 代码块豁免） |
| `src/core/hash.ts` | contentHash / stableId / deriveSceneId（与 worldforge 算法一致） |
| `src/core/compile.ts` | source → compiled 确定性投影 |
| `src/core/repo.ts` | 仓库内路径解析 |
| `src/core/schema.ts` | ajv 加载与校验 |
| `src/core/yaml.ts` | front-matter 拆分、UTF-8 读取 |
| `src/validate/pack.ts` | 内容包校验器（含 reviewed 信封校验） |
| `src/validate/plugin.ts` | 插件仓库校验器 |
| `src/validate/reviewed.ts` | reviewed 信封校验器（信封/快照形状校验，promote 复用） |
| `schemas/` | 内置 JSON Schema（8 个） |
| `templates/pack/` | pack 骨架模板（{{namespace}}/{{today}} 占位符） |
| `templates/plugin/` | 插件仓库模板（{{name}} 占位符） |
| `tests/` | vitest 测试 |

## 内容包 source 分类

| source 目录 | type | 文件格式 |
|---|---|---|
| `world/` | `world` | Markdown + front-matter |
| `regions/` | `region` | Markdown + front-matter |
| `factions/` | `faction` | Markdown + front-matter |
| `scenes/` | `scene` | Markdown + front-matter |
| `characters/` | `character` | Markdown + front-matter |
| `rules/` | `rule-data` | 纯 YAML |
| `styles/` | `style-profile` | 纯 YAML |

## 本仓库必读文档

本仓库必读文档：README.md、docs/scaffold-design.md、docs/content-format.md、agent-rules/ 四个文件。

## 权威格式

- 内容包格式、front-matter 字段、目录约束、禁止内容以 `docs/content-format.md` 为唯一权威。
- 脚手架内置 schema 必须与 `docs/content-format.md` 保持一致；文档改动时同步更新 schema、tests、README。
- 信封结构（schemaVersion + snapshot + contentHash）、sceneId 派生与 contentHash 算法必须与 worldforge `toSceneSnapshotRef` / `deriveSceneId` / `computeStateHash` 保持一致（scaffold 自包含实现于 `src/core/hash.ts`，不 import worldforge）。
