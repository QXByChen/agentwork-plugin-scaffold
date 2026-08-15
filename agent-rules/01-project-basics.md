---
alwaysApply: true
---
# 项目基本概念

你在 agentwork-plugin-scaffold 仓库根目录工作。

## 定位

- 脚手架生成器：生成 worldforge 规则插件仓库模板与内容包骨架，并提供校验工具。
- 第一版只实现 `pack` 与 `validate pack`；`plugin` / `validate plugin` 按 docs/scaffold-design.md 实现顺序留待后续。
- 不发布 npm，不做图形界面，不生成 CI，不在模板中内置任何世界内容。

## 目录结构

```
src/
├── cli.ts                 # 命令入口
├── commands/              # pack / validate pack 命令
├── core/                  # constants / forbidden / repo / schema / yaml
└── validate/pack.ts       # 内容包校验器
schemas/                   # 内置 JSON Schema（pack + 7 类 source）
templates/pack/            # pack 骨架模板
tests/                     # vitest 测试
```

## 仓库分区

| 路径 | 职责 |
|---|---|
| `src/cli.ts` | CLI 入口：命令分派、帮助、直接运行判断 |
| `src/commands/` | `pack` / `validate-pack` 命令实现 |
| `src/core/constants.ts` | namespace/id 规则、目录→type 映射 |
| `src/core/forbidden.ts` | 禁止内容扫描 |
| `src/core/repo.ts` | 仓库内路径解析 |
| `src/core/schema.ts` | ajv 加载与校验 |
| `src/core/yaml.ts` | front-matter 拆分、UTF-8 读取 |
| `src/validate/pack.ts` | 内容包校验器（可编程调用） |
| `schemas/` | 内置 JSON Schema（8 个） |
| `templates/pack/` | pack 骨架模板 |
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
