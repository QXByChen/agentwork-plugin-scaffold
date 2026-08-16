---
alwaysApply: true
---
# 最佳实践与边界

## 边界与开发规范

### 边界

- 不 import DSH 内部模块，不依赖 worldforge。
- 不发布 npm，不生成 CI 配置。
- 不在模板或测试 fixture 中内置任何世界内容。
- 生成的内容包是纯数据：不包含可执行代码、脚本、绝对路径、外部 include。
- 生成的 pack 骨架必须能立即通过 `validate pack`；生成的插件模板必须能立即通过 `validate plugin`。
- content 仓库只读作为校验 fixture，不得修改；写操作（compile/promote/candidates adopt）只在临时副本上验证。

### 开发规范

- 不硬编码机器绝对路径；默认 fixture 用相对路径 `..\content\packs\kalan-test-fixture`（测试夹具包，正式 kalan 包在会话 C 完成前没有 reviewed 快照），并允许 `KALAN_PACK_PATH` 覆盖。
- front-matter 拆分与 UTF-8 读取统一走 `src/core/yaml.ts`。
- 禁止内容扫描独立在 `src/core/forbidden.ts`；新增禁止项时同步反例测试与 `docs/content-format.md`。
- contentHash / sceneId 派生算法独立在 `src/core/hash.ts`，必须与 worldforge `computeStateHash` / `deriveSceneId` 保持一致；修改时用 kalan 审定快照实测（hash 重算一致）。
- 依赖保持 `ajv + yaml + vitest + typescript`，不引入额外重量级框架。
- 文档与代码行为不一致时，先报告，不改代码。

## 会话流程

1. 先读本仓库 README.md 与 docs/ 两个快照；开发阶段的 planning 管理文档由规划会话另行下达，不作为本仓库前置依赖。
2. 先汇报对当前任务与验收标准的理解。
3. 实施代码与测试。
4. 跑 `npm run typecheck`、`npm test`、`validate pack` / `validate reviewed` 校验 kalan。
5. 汇报：改动清单、测试结果、validate kalan 结果。

## 提交与推送

- 默认不提交、不推送。
- 只有用户明确要求时才 `git add/commit`；单人直推 master，不走 PR。
- 提交前确认工作树无意外文件。

## 汇报格式

- typecheck：通过/失败
- test：通过/失败（附测试数）
- validate kalan：通过/失败（附 source 文件数与错误清单）
- 改动文件清单