/**
 * agentwork-plugin-scaffold CLI 入口。
 * 设计规格见 docs/scaffold-design.md；校验规则见 docs/content-format.md。
 *
 * 直接运行（Node >= 22.18 自带 type stripping）：
 *   node src/cli.ts pack <namespace> [--target <dir>] [--force]
 *   node src/cli.ts validate pack <path>
 *   node src/cli.ts plugin <name> [--target <dir>] [--force]
 *   node src/cli.ts validate plugin <path> [--run-tests] [--world-names a,b]
 *   node src/cli.ts compile <path>
 *   node src/cli.ts promote <path> [--scene <name>] [--force]
 *   node src/cli.ts validate reviewed <path>
 *   node src/cli.ts candidates list <path>
 *   node src/cli.ts candidates adopt <path> <candidate> [--target <source-rel>]
 */
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'
import { packCommand } from './commands/pack.ts'
import { validatePackCommand } from './commands/validate-pack.ts'
import { pluginCommand } from './commands/plugin.ts'
import { validatePluginCommand } from './commands/validate-plugin.ts'
import { compileCommand } from './commands/compile.ts'
import { promoteCommand } from './commands/promote.ts'
import { validateReviewedCommand } from './commands/validate-reviewed.ts'
import { candidatesCommand } from './commands/candidates.ts'

const HELP = `agentwork-plugin-scaffold — worldforge 插件与内容包脚手架

用法：
  node src/cli.ts pack <namespace> [--target <dir>] [--force]
      在 <dir>/packs/<namespace>/ 生成四层结构骨架（默认 <dir> 为当前目录）。
      --target  生成基目录（默认：当前目录）
      --force   目标目录已存在时覆盖

  node src/cli.ts validate pack <path>
      按 content-format.md 校验内容包目录：目录结构与 pack.yaml、source
      front-matter 与类型专属字段、reviewed 快照信封、无脚本/绝对路径/外部 include。

  node src/cli.ts plugin <name> [--target <dir>] [--force]
      生成 agentwork-plugin-<name> 仓库模板（默认 <dir> 为当前目录）。

  node src/cli.ts validate plugin <path> [--run-tests] [--world-names a,b]
      校验插件仓库：目录/包名、package.json/cordis.yml/tsconfig 字段、无 DSH
      内部 import、无世界专名硬编码、无 canonical writer 标识、测试结构与
      双语 README。
      --run-tests    实际运行 npm test（需插件目录已 npm install）
      --world-names  世界专名黑名单（逗号分隔，默认 kalan）

  node src/cli.ts compile <path>
      source → compiled 重建（scene→SceneSnapshot、character→ActorTemplate、
      rule-data→规则数据、style-profile→文风；world/region/faction 跳过）。

  node src/cli.ts promote <path> [--scene <name>] [--force]
      compiled → reviewed 信封生成：contentHash 对 snapshot 对象计算，
      写入 reviewed/snapshots/<namespace>-scene-<name>-<version>.json。
      --scene  只 promote 指定场景（compiled/scenes 下文件 stem）
      --force  覆盖已存在的审定快照（默认保护已审阅内容）

  node src/cli.ts validate reviewed <path>
      校验 reviewed 快照信封：结构、contentHash 重算、provenance approved
      且完整、sceneId 派生一致、namespace 一致。

  node src/cli.ts candidates list <path>
      列出 candidates/ 下待审阅候选（含 evidence 摘要）。

  node src/cli.ts candidates adopt <path> <candidate> [--target <source-rel>]
      把候选 adopt 到 source/ 目标文档（要求非空 evidence 引用，fail closed；
      写入后整包复验，失败自动回滚；候选归档到 candidates/adopted/<date>/）。

退出码：0 通过；1 用法/内部错误；2 校验或编译失败。`

export async function main(argv: string[]): Promise<number> {
  const [cmd, ...rest] = argv
  switch (cmd) {
    case undefined:
    case '--help':
    case '-h':
      console.log(HELP)
      return 0
    case 'pack':
      return packCommand(rest)
    case 'plugin':
      return pluginCommand(rest)
    case 'compile':
      return compileCommand(rest)
    case 'promote':
      return promoteCommand(rest)
    case 'candidates':
      return candidatesCommand(rest)
    case 'validate': {
      const [sub, ...subRest] = rest
      if (sub === 'pack') return validatePackCommand(subRest)
      if (sub === 'plugin') {
        // 解析 --run-tests / --world-names
        const runTests = subRest.includes('--run-tests')
        const cleaned: string[] = []
        let worldTerms: string[] | undefined
        for (let i = 0; i < subRest.length; i++) {
          const a = subRest[i]
          if (a === '--run-tests') continue
          if (a === '--world-names') {
            const v = subRest[i + 1]
            if (v !== undefined && !v.startsWith('-')) {
              worldTerms = v.split(',').map((s) => s.trim()).filter((s) => s.length > 0)
              i++
            }
            continue
          }
          cleaned.push(a)
        }
        return validatePluginCommand(cleaned, { runTests, worldTerms })
      }
      if (sub === 'reviewed') return validateReviewedCommand(subRest)
      console.error(`未知子命令：${sub ?? '(空)'}\n用法：node src/cli.ts validate <pack|plugin|reviewed> <path>`)
      return 1
    }
    default:
      console.error(`未知命令：${cmd}\n`)
      console.log(HELP)
      return 1
  }
}

/** 仅当本文件被 node 直接执行时才运行 main（测试中 import 时不触发）。 */
function isMainModule(): boolean {
  const entry = process.argv[1]
  if (!entry) return false
  const a = resolve(entry)
  const b = fileURLToPath(import.meta.url)
  return process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b
}

if (isMainModule()) {
  main(process.argv.slice(2)).then(
    (code) => {
      process.exitCode = code
    },
    (err) => {
      console.error(err)
      process.exitCode = 1
    },
  )
}
