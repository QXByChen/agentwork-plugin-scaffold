import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { PLUGIN_SHORT_NAME_RE } from '../core/constants.ts'
import { pluginTemplatesDir } from '../core/repo.ts'

export interface PluginArgs {
  name?: string
  /** 生成基目录（默认当前目录），产物为 <target>/agentwork-plugin-<name>/ */
  target?: string
  force: boolean
}

export type PluginParseResult = PluginArgs | { error: string }

export function parsePluginArgs(args: string[]): PluginParseResult {
  const parsed: PluginArgs = { force: false }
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
  if (positional.length !== 1) return { error: '需要且仅需要一个插件名参数' }
  if (!PLUGIN_SHORT_NAME_RE.test(positional[0])) {
    return { error: `非法插件名：${positional[0]}（需匹配 ^[a-z][a-z0-9-]{1,31}$）` }
  }
  if (positional[0].startsWith('agentwork-plugin-')) {
    return { error: `插件名不应带 agentwork-plugin- 前缀（会自动拼装）：${positional[0]}` }
  }
  parsed.name = positional[0]
  return parsed
}

/** `node src/cli.ts plugin <name>` 命令实现。 */
export function pluginCommand(args: string[]): number {
  const parsed = parsePluginArgs(args)
  if ('error' in parsed) {
    console.error(`plugin 用法错误：${parsed.error}`)
    console.error('用法：node src/cli.ts plugin <name> [--target <dir>] [--force]')
    return 1
  }
  const name = parsed.name as string
  const base = resolve(parsed.target ?? process.cwd())
  const pluginDir = join(base, `agentwork-plugin-${name}`)
  if (existsSync(pluginDir)) {
    if (!parsed.force) {
      console.error(`目标已存在：${pluginDir}（如需覆盖请加 --force）`)
      return 1
    }
    rmSync(pluginDir, { recursive: true, force: true })
  }
  generatePlugin(pluginDir, name)
  printGenerated(pluginDir)
  return 0
}

/** 在 pluginDir 生成 agentwork-plugin-<name> 仓库模板。 */
export function generatePlugin(pluginDir: string, name: string): void {
  const files: Array<{ src: string; dest: string }> = []
  collectTemplateFiles(pluginTemplatesDir, '', files)
  for (const f of files) {
    const content = readFileSync(f.src, 'utf8').replaceAll('{{name}}', name)
    const dest = join(pluginDir, f.dest)
    mkdirSync(dirname(dest), { recursive: true })
    writeFileSync(dest, content, 'utf8')
  }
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

function printGenerated(pluginDir: string): void {
  console.log(`已生成插件仓库骨架：${pluginDir}`)
  console.log('├── package.json / cordis.yml / tsconfig.json / vitest.config.ts')
  console.log('├── README.md / README.zh.md / AGENTS.md')
  console.log('├── src/')
  console.log('│   ├── index.ts / contracts.ts / rules.ts / tools.ts')
  console.log('└── tests/')
  console.log('    ├── unit/ / contract/ / fixtures/')
  console.log(`下一步：node src/cli.ts validate plugin ${pluginDir}`)
}
