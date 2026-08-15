---
alwaysApply: true
---
# 校验规则

`validate pack` / `validate plugin` / `validate reviewed` 分别按 `docs/content-format.md` 与 `docs/scaffold-design.md` 执行。

## 校验分层（validate pack）

按以下顺序执行，任一层出现 error 级问题最终退出码为 `2`：

| 层 | 检查内容 |
|---|---|
| 1 目录与清单 | pack 根与 source 目录白名单 |
| 2 pack.yaml | 字段 schema、namespace 与目录名一致、正则匹配 |
| 3 source 文件 | front-matter/纯 YAML、通用字段、类型专属字段、type 与目录一致、文件名与 id 末段一致、id 唯一、refs 内部引用 |
| 4 禁止内容 | 脚本、代码块、import/require、绝对路径、外部 URL、外部 include |
| 5 reviewed 信封 | reviewed/snapshots/*.json 信封结构、contentHash 重算、provenance approved、sceneId 派生一致 |

错误输出约定：逐条输出 `✖ [scope] file：message` 或 `⚠ [scope] file：message`；最后输出“校验结果：失败（N 个错误，M 个 source 文件）”或“校验结果：通过（M 个 source 文件）”。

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
- Markdown 代码块（包级 `README*.md` 说明文档除外——它们是说明文档而非 source 内容文档，允许用代码块展示格式示例）。
- `import` / `require` 语句。
- 绝对路径（Windows `C:\…`、Unix `/…`）与外部 URL。
- 外部 include 指令（`!include`、`#include`、`{% include`、`{{ include`）。

## reviewed 信封（validate reviewed / validate pack 第 5 层）

- 信封结构：外层 `schemaVersion: "1"` + `snapshot` + `contentHash`；`contentHash` 不得放在 `snapshot` 内部。
- `contentHash`：`sha256:<64 hex>`，对 `snapshot` 对象重算必须一致（键排序 + sha256，与 worldforge `computeStateHash` 一致）。
- snapshot：`schemaVersion: "1"`；`sceneId` 必须等于 `deriveSceneId(namespace, sceneVersion)`；`namespace` 与 pack.yaml 一致。
- provenance：`sourceVersion` 非空、`exclusions` 字符串数组、`reviewStatus: approved`。
- baseline：time/place 非空字符串、reachability 字符串映射。
- populationTemplates：键 → 模板对象，`templateRef` 与键一致，background 非空、occupations/appearance/commonKnowledge 字符串数组。
- fixedNpcRefs：npcRef/seed 非空字符串数组。
- actorProfiles（可选）：键 → 认知档案，键 ∈ fixedNpcRefs；identity（name/role/publicDescription）、cognition（knowledge.known/unknown、goals、relationships、privateState、publicState、secrets）结构合法。
- 全包 sceneId 唯一；文件名建议 `<namespace>-scene-<name>-<version>.json`（不符合为 warn）。

## compile / promote 规则

- `compile`：先校验 source（复用 validate pack，跳过 reviewed 检查）；失败不写任何 compiled 文件。compiled 是确定性投影（相同 source → 相同字节，幂等可重建）。
- `compile` 的 actorProfiles（M4-B2）：对 scene `fixedNpcRefs` 中每个 `npcRef`，按 `actorRef` 找到 `source/characters/` 对应文档生成 `ActorCognitionProfile`（`identity{name, role, publicDescription}`、`cognition{knowledge, goals, relationships, privateState, publicState, secrets}`；`publicState` 缺省编译为 `state`）。`identity` / `goals` / `privateState` / `secrets` 任一缺失 → 不生成该 profile，warn 列出缺失字段清单（内容作者补充 front-matter 后重新 compile，**禁止用正文猜测填充**）；`npcRef` 无对应 character 文档 → warn。character 审定档案字段为**可选**（缺失不影响 validate pack），定义见 `docs/content-format.md` 3.3。
- `promote`：compiled 场景快照必须通过形状校验（sceneId 派生一致、namespace 一致、provenance 完整）；置 `reviewStatus: approved` 后生成信封；默认拒绝覆盖已存在审定快照，`--force` 才覆盖。
- 人工审阅发生在 compiled → reviewed 之间：compiled 可由 source 重建（不提交），reviewed 是带 hash 封装的审定内容（提交）。

## 插件仓库（validate plugin）

| 层 | 检查内容 |
|---|---|
| 1 目录/包名 | 目录名与 package.json name 均匹配 `^agentwork-plugin-[a-z][a-z0-9-]*$`（不一致为 warn） |
| 2 package.json | `type: module`、`scripts.typecheck/test` 非空、建议 engines.node >= 22.18（warn） |
| 3 cordis.yml | 插件行列表；每组（cordis:group）必须显式声明非空 `isolate` realm；至少一行（id/name/path）引用包名 |
| 4 tsconfig | tsconfig.json 存在且含 compilerOptions；vitest.config.ts 存在 |
| 5 imports | src/ 与 tests/ 的 import/export-from/require 说明符：禁止 DSH 内部模块（`@deepseek-ai/dsh-*`，SDK seam `@deepseek-ai/dsh-agent-rp-*` 除外）、禁止含 `worldforge` 的路径、禁止绝对路径 |
| 6 世界专名 | 代码中出现默认世界专名 `kalan`（可 `--world-names` 覆盖）报错——规则数据应来自内容包 rule-data |
| 7 canonical writer | 命中 `register\w*Canonical\w*` / `canonicalWriter` / `writeCanonical(` / `commitCanonical(` 标识报错（启发式） |
| 8 测试 | tests/unit 与 tests/contract 各含至少一个 `*.test.ts`；`--run-tests` 时实际运行 `npm test` |
| 9 README | `README.md` 与 `README.zh.md` 存在且非空 |
