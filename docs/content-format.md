# 内容包格式与 Schema 细则（第一版，供实施）

> 本文件为 scaffold 仓库内快照，仓库内开发以本文件为准。

> 状态：细则草案，已与 content-policy.md 一致；后续在脚手架和 M2 实施中验证调整。
> 适用范围：`agentwork-content` 仓库内 `packs/<namespace>/` 下的所有内容包。

## 一、目录结构（总仓）

```
agentwork-content/
├── README.md
└── packs/
    └── <namespace>/                  # 例如 kalan
        ├── pack.yaml                 # 包清单（人写，必提交）
        ├── source/                   # 人写源（md/yaml，必提交）
        │   ├── world/
        │   ├── regions/
        │   ├── factions/
        │   ├── scenes/
        │   ├── characters/
        │   ├── rules/
        │   └── styles/
        ├── compiled/                 # 生成产物（忽略，不提交；可本地重建）
        ├── reviewed/                 # 审定快照（必提交，运行时唯一读取）
        │   └── snapshots/
        └── candidates/               # 回写候选（必提交，待审阅）
            └── <yyyy-mm-dd>/
```

## 二、pack.yaml

```yaml
namespace: kalan
schemaVersion: 1
name: 卡兰大陆
description: 经典西幻原创化世界内容包
reviewStatus: approved
version: 0.1.0
dependencies:
  plugins: []
  contentPacks: []
provenance:
  sourceVersion: 0.1.0
  exclusions: []
```

字段说明：
- `namespace`：唯一，目录名一致，`[a-z][a-z0-9-]{1,31}`。
- `schemaVersion`：包清单格式版本，当前 `1`。
- `reviewStatus`：包级审阅状态，`draft` 或 `approved`。
- `version`：包内容版本；内容变更必须递增。
- `dependencies.plugins`：本包依赖的规则插件包名列表，运行时校验插件集 hash。
- `dependencies.contentPacks`：依赖的其他内容包。
- `provenance.exclusions`：来源排除项（NSFW、第三方 IP 等）。

## 三、source 文件格式

### 3.1 通用规则

- 文字类文档 = Markdown 正文 + YAML front-matter。
- 纯数据类文档 = 纯 YAML（无正文）：`rules/` 与 `styles/`。
- 文件名与 `id` 后缀一致；路径层级与 id 命名空间一致。
- 正文禁止：可执行脚本、代码块、绝对路径、外部 include；内部引用用相对路径或 `id:`。
- 每个 source 文件头必须有 front-matter。

### 3.2 通用 front-matter 字段

| 字段 | 必填 | 说明 |
|---|---|---|
| `id` | 是 | 稳定标识，如 `kalan/scene/border-town` |
| `type` | 是 | `world` / `region` / `faction` / `scene` / `character` / `rule-data` / `style-profile` |
| `schemaVersion` | 是 | 当前 `1` |
| `status` | 是 | `draft` / `reviewed` / `superseded` |
| `tags` | 否 | 检索标签 |
| `provenance` | 是 | `{ sourceVersion, exclusions }` |
| `refs` | 否 | 内部引用 id 列表 |
| `updated` | 是 | `YYYY-MM-DD` |

### 3.3 各 type 专属字段

**world**
```yaml
---
id: kalan/world/overview
type: world
schemaVersion: 1
status: draft
tags: [kalan]
provenance: { sourceVersion: "0.1.0", exclusions: [] }
updated: 2026-08-14
name: 卡兰大陆
genre: 经典西幻
---
# 正文：世界总览、历史、地理、势力、通用规则
```

**region**
```yaml
---
id: kalan/region/border-town
type: region
schemaVersion: 1
status: draft
tags: [kalan, border]
provenance: { sourceVersion: "0.1.0", exclusions: [] }
updated: 2026-08-14
name: 边境城镇
parentWorld: kalan/world/overview
reachability: []
---
# 正文：城镇说明、可达地点、社会背景
```

**faction**
```yaml
---
id: kalan/faction/merchant-guild
type: faction
schemaVersion: 1
status: draft
tags: [kalan]
provenance: { sourceVersion: "0.1.0", exclusions: [] }
updated: 2026-08-14
name: 商人工会
parentWorld: kalan/world/overview
---
# 正文：势力背景、目标、关系
```

**scene**
```yaml
---
id: kalan/scene/border-town
type: scene
schemaVersion: 1
status: draft
tags: [kalan, border]
provenance: { sourceVersion: "0.1.0", exclusions: [] }
updated: 2026-08-14
sceneId: kalan/scene/border-town
sceneVersion: 0.1.0
region: kalan/region/border-town
baseline:
  time: 白天
  place: 边境城镇集市口
  reachability:
    market: 集市口
    north-gate: 北门
    tavern: 酒馆
populationTemplates:
  - templateRef: kalan/template/townsfolk
    background: 边境城镇普通居民
    occupations: [小贩, 脚夫, 手艺人]
    appearance: [亚麻短衣, 旧斗篷]
    commonKnowledge: [本地物价, 北门有卫兵]
fixedNpcRefs:
  - npcRef: kalan/character/innkeeper
    seed: "0.1"
---
# 正文：场景描述、氛围、可能事件，供 GM 与模型使用
```

**character**
```yaml
---
id: kalan/character/innkeeper
type: character
schemaVersion: 1
status: draft
tags: [kalan, npc]
provenance: { sourceVersion: "0.1.0", exclusions: [] }
updated: 2026-08-14
actorRef: kalan/character/innkeeper
tier: minor
templateRef: kalan/template/innkeeper
scene: kalan/scene/border-town
knowledge:
  known: [kalan/fact/innkeeper-name]
  unknown: []
relationships: {}
state: {}
---
# 正文：人物小传、性格、目标、秘密
```

**rule-data**（纯 YAML）
```yaml
id: kalan/rule/card-creation
type: rule-data
schemaVersion: 1
status: draft
tags: [kalan, card]
provenance: { sourceVersion: "0.1.0", exclusions: [] }
updated: 2026-08-14
rules:
  - id: card-rarity-check
    description: 角色卡稀有度必须符合世界规则
    appliesTo: [character]
    constraints:
      - field: rarity
        allowed: [common, uncommon, rare]
```

**style-profile**（纯 YAML）
```yaml
id: kalan/style/default-prose
type: style-profile
schemaVersion: 1
status: draft
tags: [kalan, prose]
provenance: { sourceVersion: "0.1.0", exclusions: [] }
updated: 2026-08-14
person: 第三人称
tense: 过去时
sentence: 中短句为主
forbidden: [现代词汇, 网络用语]
qualityTags: [具体动作, 环境细节, 对话推进]
examples: []
```

## 四、编译与审阅规则

1. `source/` 只允许上述格式；编译脚本逐文件校验 front-matter 与 YAML schema。
2. `compiled/` 由 source 生成：scene → SceneSnapshot JSON；character → ActorTemplate JSON；rule-data → 规则数据 JSON；style-profile → 文风 JSON。
3. `reviewed/` 由 compiled 经人工审阅后生成；运行时只读这里。**快照文件采用信封结构**：外层 `schemaVersion: "1"` + `snapshot`（完整 SceneSnapshot/ActorTemplate 等对象）+ `contentHash`（对 `snapshot` 对象计算，算法与 worldforge `toSceneSnapshotRef` 一致）。`contentHash` 不得放在 `snapshot` 对象内部。**SceneSnapshot 的 `sceneId` 是稳定 id**：M2 单场景内容包下由 `deriveSceneId(namespace, sceneVersion)` 派生（`scene_` + 前 32 位 sha256 十六进制）；source 文档中的可读 `sceneId`/`id` 用于内容管理与内部引用，编译时映射为稳定 `sceneId`。
4. 提交策略：`source/`、`reviewed/`、`candidates/` 提交；`compiled/` 不提交，可随时由 source 重建。
5. 回写：游戏导出只写 `candidates/<yyyy-mm-dd>/`；人工 adopt/edit/reject 后更新 source，重新编译出新 reviewed 版本。
6. 状态语义：`source/` 文档 `status` 描述该源文件状态（`draft` / `reviewed` / `superseded`）；`pack.yaml.reviewStatus` 描述整个包是否审定（`draft` / `approved`）。二者独立，审定的包允许其源文件 `status: draft` 表示“原文仍在持续修订”。

## 五、命名与引用规范

- id 用 `/` 分层：`<namespace>/<type>/<name>`。
- 文件名用 kebab-case；`id` 与文件路径必须一致。
- `refs` 只填 id，不填路径。
- 同一 namespace 内 id 唯一；重复 id 在编译时失败。
- `templateRef` 允许引用未在本包单独成文的模板 id（如 `kalan/template/innkeeper`），运行时按字符串透传；需要固定模板内容时应补充对应模板文档。
