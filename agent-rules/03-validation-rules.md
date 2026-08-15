---
alwaysApply: true
---
# 校验规则

`validate pack` 按 `docs/content-format.md` 执行，当前范围：

## 目录与清单

- pack 根只允许：`pack.yaml / source / compiled / reviewed / candidates`。
- `source/` 下只允许：`world / regions / factions / scenes / characters / rules / styles`，不允许散放文件。
- `pack.yaml` 的 `namespace` 必须与目录名一致，匹配 `^[a-z][a-z0-9-]{1,31}$`。

## source 文件

- `.md` 必须有 YAML front-matter；`.yaml/.yml` 为纯 YAML 映射。
- 通用字段：`id / type / schemaVersion / status / provenance / updated` 等，按对应 schema 校验。
- `type` 必须与所在目录一致；文件名必须与 `id` 末段一致。
- `id` 以 `<namespace>/` 开头且全包唯一；`refs` 只允许内部 id。
- `rules/` 与 `styles/` 为纯 YAML；其余文字类为 Markdown 正文。

## 禁止内容

- 可执行脚本：shebang、`<script>`、`javascript:`、HTML 事件处理器。
- Markdown 代码块。
- `import` / `require` 语句。
- 绝对路径（Windows `C:\…`、Unix `/…`）与外部 URL。
- 外部 include 指令（`!include`、`#include`、`{% include`、`{{ include`）。

## 当前不校验

- 第一版不校验 `reviewed/` 快照结构（M2 后按需启用）。
- `compiled/` 重建与 hash 一致性校验延后到编译工具完成后。
