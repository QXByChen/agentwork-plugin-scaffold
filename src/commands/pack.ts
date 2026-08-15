import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { NAMESPACE_RE } from '../core/constants.ts'
import { packTemplatesDir } from '../core/repo.ts'

export interface PackArgs {
  namespace?: string
  /** 生成基目录（默认当前目录），产物为 <target>/packs/<namespace>/ */
  target?: string
  force: boolean
}

export type ParseResult = PackArgs | { error: string }

export function parsePackArgs(args: string[]): ParseResult {
  const parsed: PackArgs = { force: false }
  const positional: string[] = []
  for (let i = 0; i < args.length; i++) {
    const a = args[i]
    if (a === '--target') {
      const v = args[i + 1]
      if (v === undefined || v.startsWith('-')) return { error: '--target 缺少目录参数' }
      parsed.target = v
      i++
    } else if (a === '--force') {
      parsed.force = true
    } else if (a.startsWith('-')) {
      return { error: `未知选项：${a}` }
    } else {
      positional.push(a)
    }
  }
  if (positional.length !== 1) return { error: '需要且仅需要一个 namespace 参数' }
  if (!NAMESPACE_RE.test(positional[0])) {
    return { error: `非法 namespace：${positional[0]}（需匹配 ^[a-z][a-z0-9-]{1,31}$）` }
  }
  parsed.namespace = positional[0]
  return parsed
}

/** `node src/cli.ts pack <namespace>` 命令实现。 */
export function packCommand(args: string[]): number {
  const parsed = parsePackArgs(args)
  if ('error' in parsed) {
    console.error(`pack 用法错误：${parsed.error}`)
    console.error('用法：node src/cli.ts pack <namespace> [--target <dir>] [--force]')
    return 1
  }
  const namespace = parsed.namespace as string
  const base = resolve(parsed.target ?? process.cwd())
  const packDir = join(base, 'packs', namespace)
  if (existsSync(packDir)) {
    if (!parsed.force) {
      console.error(`目标已存在：${packDir}（如需覆盖请加 --force）`)
      return 1
    }
    rmSync(packDir, { recursive: true, force: true })
  }
  generatePack(packDir, namespace)
  printGenerated(packDir)
  return 0
}

/** 在 packDir 生成 <namespace> 的四层结构骨架（pack.yaml + source/compiled/reviewed/candidates）。 */
export function generatePack(packDir: string, namespace: string): void {
  const today = formatToday()
  const files: Array<{ src: string; dest: string }> = []
  collectTemplateFiles(packTemplatesDir, '', files)
  for (const f of files) {
    const content = readFileSync(f.src, 'utf8')
      .replaceAll('{{namespace}}', namespace)
      .replaceAll('{{today}}', today)
    const dest = join(packDir, f.dest)
    mkdirSync(dirname(dest), { recursive: true })
    writeFileSync(dest, content, 'utf8')
  }
  // compiled/ 生成产物目录（不提交，可重建）
  mkdirSync(join(packDir, 'compiled'), { recursive: true })
}

function collectTemplateFiles(dir: string, relPrefix: string, out: Array<{ src: string; dest: string }>): void {
  for (const entry of readdirSync(dir)) {
    if (entry.startsWith('.')) continue
    const p = join(dir, entry)
    const rel = relPrefix ? `${relPrefix}/${entry}` : entry
    if (statSync(p).isDirectory()) collectTemplateFiles(p, rel, out)
    else out.push({ src: p, dest: rel })
  }
}

function printGenerated(packDir: string): void {
  console.log(`已生成内容包骨架：${packDir}`)
  console.log('├── pack.yaml')
  console.log('├── source/')
  console.log('│   ├── world/overview.md')
  console.log('│   ├── scenes/example-scene.md')
  console.log('│   ├── characters/example-npc.md')
  console.log('│   ├── rules/example-rules.yaml')
  console.log('│   └── styles/default-prose.yaml')
  console.log('├── compiled/（生成产物，不提交，可重建）')
  console.log('├── reviewed/README.md')
  console.log('└── candidates/README.md')
  console.log(`下一步：node src/cli.ts validate pack ${packDir}`)
}

function formatToday(): string {
  const d = new Date()
  const mm = String(d.getMonth() + 1).padStart(2, '0')
  const dd = String(d.getDate()).padStart(2, '0')
  return `${d.getFullYear()}-${mm}-${dd}`
}
