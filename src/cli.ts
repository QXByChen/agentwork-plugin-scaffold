/**
 * agentwork-plugin-scaffold CLI 入口（第一版：pack / validate pack）。
 * 设计规格见 planning 仓库 scaffold-design.md；校验规则见 content-format.md。
 *
 * 直接运行（Node >= 22.18 自带 type stripping）：
 *   node src/cli.ts pack <namespace> [--target <dir>] [--force]
 *   node src/cli.ts validate pack <path>
 */
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'
import { packCommand } from './commands/pack.ts'
import { validatePackCommand } from './commands/validate-pack.ts'

const HELP = `agentwork-plugin-scaffold — 内容包脚手架（第一版）

用法：
  node src/cli.ts pack <namespace> [--target <dir>] [--force]
      在 <dir>/packs/<namespace>/ 生成四层结构骨架（默认 <dir> 为当前目录）。
      --target  生成基目录（默认：当前目录）
      --force   目标目录已存在时覆盖

  node src/cli.ts validate pack <path>
      按 content-format.md 校验内容包目录：
      目录结构与 pack.yaml、source 文件 front-matter 与类型专属字段、
      无脚本 / 绝对路径 / 外部 include。

其他命令（plugin / validate plugin）将在后续版本实现，见 scaffold-design.md。`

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
    case 'validate': {
      const [sub, ...subRest] = rest
      if (sub === 'pack') return validatePackCommand(subRest)
      if (sub === 'plugin') {
        console.error('validate plugin 尚未实现：第一版仅支持 pack 与 validate pack（见 scaffold-design.md 实现顺序）')
        return 1
      }
      console.error(`未知子命令：${sub ?? '(空)'}\n用法：node src/cli.ts validate pack <path>`)
      return 1
    }
    case 'plugin':
      console.error('plugin 命令尚未实现：第一版仅支持 pack 与 validate pack（见 scaffold-design.md 实现顺序）')
      return 1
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
