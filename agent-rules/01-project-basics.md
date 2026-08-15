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

## 本仓库必读文档

本仓库必读文档：README.md、docs/scaffold-design.md、docs/content-format.md、agent-rules/ 四个文件。

## 权威格式

- 内容包格式、front-matter 字段、目录约束、禁止内容以 `docs/content-format.md` 为唯一权威。
- 脚手架内置 schema 必须与 `docs/content-format.md` 保持一致；文档改动时同步更新 schema、tests、README。
