---
alwaysApply: true
---
# 命令与测试

## 常用命令

```bash
npm run typecheck   # tsc --noEmit
npm test            # vitest run
node src/cli.ts pack <namespace> [--target <dir>] [--force]
node src/cli.ts validate pack <path>
node src/cli.ts plugin <name> [--target <dir>] [--force]
node src/cli.ts validate plugin <path> [--run-tests] [--world-names a,b]
node src/cli.ts compile <path>
node src/cli.ts promote <path> [--scene <name>] [--force]
node src/cli.ts validate reviewed <path>
node src/cli.ts candidates list <path>
node src/cli.ts candidates adopt <path> <candidate> [--target <source-rel>]
node src/cli.ts --help
```

- 本地运行依赖 Node >= 22.18（直接运行 TS，无需编译）。

### 命令参数

| 命令 | 参数 | 说明 |
|---|---|---|
| `pack <namespace>` | `--target <dir>` | 生成基目录，默认当前目录；产物为 `<dir>/packs/<namespace>/` |
| | `--force` | 目标目录已存在时覆盖 |
| `validate pack <path>` | 位置参数 `<path>` | 待校验内容包目录（含 reviewed 信封校验） |
| `plugin <name>` | `--target <dir>` | 生成基目录，默认当前目录；产物为 `<dir>/agentwork-plugin-<name>/` |
| | `--force` | 目标目录已存在时覆盖 |
| `validate plugin <path>` | `--run-tests` | 实际运行 `npm test`（需插件目录已 npm install） |
| | `--world-names a,b` | 世界专名黑名单，逗号分隔（默认 `kalan`） |
| `compile <path>` | 位置参数 `<path>` | source → compiled 重建（先校验 source，失败不写任何文件） |
| `promote <path>` | `--scene <name>` | 只 promote 指定场景（compiled/scenes 下文件 stem） |
| | `--force` | 覆盖已存在的审定快照（默认保护已审阅内容） |
| `validate reviewed <path>` | 位置参数 `<path>` | reviewed 信封与 provenance 校验 |
| `candidates list <path>` | 位置参数 `<path>` | 列出待审阅候选（含 evidence 摘要） |
| `candidates adopt <path> <candidate> [--target <source-rel>]` | `--target` | adopt 目标 source 文档相对路径（必须 `source/` 开头） |
| `--help` / `-h` | — | 打印帮助 |

### 退出码

| 码 | 含义 |
|---|---|
| `0` | 通过（或帮助信息） |
| `1` | 用法错误或内部错误 |
| `2` | 校验/编译/promote 失败（存在 error 级问题） |

## 测试要求

### 测试分类

| 分类 | 覆盖内容 |
|---|---|
| 生成与自校验 | `pack` 生成四层骨架且通过 `validate pack`；`plugin` 生成完整模板且通过 `validate plugin` |
| 正向 fixture | `validate pack` / `validate reviewed` 对 content 仓库 `packs/kalan-test-fixture`（测试夹具包）通过（默认 `..\content\packs\kalan-test-fixture`，可用 `KALAN_PACK_PATH` 覆盖）；`compile` / `promote` / `candidates adopt` 对 kalan-test-fixture 的临时副本通过；rule-data `data` 参数表随 `rules` 投影（缺失行为不变、非法 fail-closed） |
| 反例矩阵 | pack：缺 front-matter、错误 type、脚本片段、绝对路径、外部 include/URL、namespace 不一致、重复 id、文件名与 id 不符、refs 路径、未知目录；reviewed：contentHash 不匹配、reviewStatus 非 approved、provenance 缺失、sceneId 派生不一致、重复 sceneId、actorProfiles 越界；plugin：目录/包名、package.json 字段、cordis.yml realm、DSH 内部 import、世界专名、canonical writer 标识、README 双语、tests 结构；candidates：无 evidence、目录外、target 逃逸、校验失败回滚 |
| actorProfiles（B2） | 现有 kalan（character 缺审定档案字段）compile 产生 warn 且无 actorProfiles；补齐字段的 kalan 副本 compile 产物 actorProfiles 与 M3 审定快照语义一致（键集/identity/knowledge 等）；promote 后 validate reviewed 通过 |
| CLI 冒烟 | 真实进程运行 `node src/cli.ts` 全部命令，验证退出码与输出 |

- content 仓库只读作为校验 fixture，不得修改；`compile` / `promote`（写 compiled/、reviewed/）只能在 kalan 的临时副本上运行。

## 完成前必跑

```bash
npm run typecheck
npm test
node src/cli.ts validate pack ..\content\packs\kalan-test-fixture
node src/cli.ts validate reviewed ..\content\packs\kalan-test-fixture
```

- 若需实测 compile/promote/candidates adopt，先把 kalan 拷贝到临时目录再运行。