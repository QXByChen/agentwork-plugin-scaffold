/**
 * 插件仓库校验器（可编程调用）：按 docs/scaffold-design.md 第五节校验
 * agentwork-plugin-* 仓库。
 */
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { basename, extname, join, relative } from 'node:path'
import { spawnSync } from 'node:child_process'
import { parse as yamlParse } from 'yaml'
import {
  CANONICAL_WRITER_PATTERNS,
  DEFAULT_WORLD_TERMS,
  PLUGIN_NAME_RE,
  PLUGIN_SDK_IMPORT_PREFIXES,
} from '../core/constants.ts'
import { readUtf8 } from '../core/yaml.ts'

export type IssueLevel = 'error' | 'warn'

export interface PluginValidationIssue {
  level: IssueLevel
  /** 校验分组：path / package.json / cordis.yml / tsconfig / imports / content / writer / tests / readme / run */
  scope: string
  /** 相对插件根的文件路径（如有） */
  file?: string
  message: string
}

export interface PluginValidationReport {
  pluginDir: string
  issues: PluginValidationIssue[]
  /** 已扫描的 src/tests 代码文件数 */
  sourceFileCount: number
}

export interface PluginValidationOptions {
  /** 世界专名黑名单（覆盖默认值） */
  worldTerms?: readonly string[]
  /** 是否实际运行 `npm test`（需要插件目录已 npm install） */
  runTests?: boolean
}

export function hasErrors(report: PluginValidationReport): boolean {
  return report.issues.some((i) => i.level === 'error')
}

type Push = (level: IssueLevel, scope: string, message: string, file?: string) => void

/** 按 scaffold-design.md 第五节校验插件仓库。 */
export function validatePlugin(pluginDir: string, options: PluginValidationOptions = {}): PluginValidationReport {
  const issues: PluginValidationIssue[] = []
  let sourceFileCount = 0

  const push: Push = (level, scope, message, file) => {
    const issue: PluginValidationIssue = { level, scope, message }
    if (file !== undefined) issue.file = file
    issues.push(issue)
  }

  // 1. 目录存在性
  if (!existsSync(pluginDir) || !statSync(pluginDir).isDirectory()) {
    push('error', 'path', `目录不存在或不是目录：${pluginDir}`)
    return { pluginDir, issues, sourceFileCount }
  }

  const relPath = (p: string) => relative(pluginDir, p).replace(/\\/g, '/')
  const dirName = basename(pluginDir)

  // 2. 目录/包名符合 agentwork-plugin-*
  if (!PLUGIN_NAME_RE.test(dirName)) {
    push('error', 'path', `目录名不符合 agentwork-plugin-*：${dirName}`)
  }

  // 3. package.json 存在且字段正确
  const pkgPath = join(pluginDir, 'package.json')
  let pkgName: string | undefined
  if (!existsSync(pkgPath)) {
    push('error', 'package.json', '缺少 package.json')
  } else {
    let pkg: unknown
    try {
      pkg = JSON.parse(readUtf8(pkgPath))
    } catch (err) {
      push('error', 'package.json', `JSON 解析失败：${(err as Error).message}`)
    }
    if (typeof pkg === 'object' && pkg !== null) {
      const rec = pkg as Record<string, unknown>
      if (typeof rec.name !== 'string' || !PLUGIN_NAME_RE.test(rec.name)) {
        push('error', 'package.json', `name 不符合 agentwork-plugin-*：${String(rec.name)}`)
      } else {
        pkgName = rec.name
        if (rec.name !== dirName) push('warn', 'package.json', `name（${rec.name}）与目录名（${dirName}）不一致`)
      }
      if (rec.type !== 'module') push('error', 'package.json', 'type 必须为 module')
      const scripts = rec.scripts
      if (typeof scripts !== 'object' || scripts === null) {
        push('error', 'package.json', '缺少 scripts（typecheck/test）')
      } else {
        const sc = scripts as Record<string, unknown>
        if (typeof sc.typecheck !== 'string' || sc.typecheck.trim() === '') push('error', 'package.json', 'scripts.typecheck 缺失')
        if (typeof sc.test !== 'string' || sc.test.trim() === '') push('error', 'package.json', 'scripts.test 缺失')
      }
      const engines = rec.engines
      if (typeof engines !== 'object' || engines === null || typeof (engines as Record<string, unknown>).node !== 'string') {
        push('warn', 'package.json', '建议声明 engines.node（>=22.18）')
      }
    }
  }

  // 4. cordis.yml 存在且插件行显式声明 realm
  const cordisPath = join(pluginDir, 'cordis.yml')
  if (!existsSync(cordisPath)) {
    push('error', 'cordis.yml', '缺少 cordis.yml')
  } else {
    let doc: unknown
    try {
      doc = yamlParse(readUtf8(cordisPath))
    } catch (err) {
      push('error', 'cordis.yml', `YAML 解析失败：${(err as Error).message}`)
    }
    if (Array.isArray(doc)) {
      let groupCount = 0
      let realmGroups = 0
      let refersToPlugin = false
      for (const row of doc) {
        if (typeof row !== 'object' || row === null) continue
        const rec = row as Record<string, unknown>
        const isGroup = rec.name === 'cordis:group' || rec.group === true
        if (!isGroup) continue
        groupCount++
        const isolate = rec.isolate
        if (typeof isolate === 'object' && isolate !== null && Object.keys(isolate as object).length > 0) {
          realmGroups++
        } else {
          push('error', 'cordis.yml', '组（cordis:group）未显式声明 isolate realm，插件行会发布到 root realm')
        }
        const config = rec.config
        if (Array.isArray(config)) {
          for (const child of config) {
            if (typeof child !== 'object' || child === null) continue
            const cr = child as Record<string, unknown>
            const ref = [cr.id, cr.name, cr.path].filter((v): v is string => typeof v === 'string')
            if (pkgName && ref.includes(pkgName)) refersToPlugin = true
          }
        }
      }
      if (groupCount === 0) push('error', 'cordis.yml', '缺少携带 isolate realm 的插件组（参考 rp-runtime 组用法）')
      else if (realmGroups === 0) push('error', 'cordis.yml', '插件行未显式声明 realm')
      if (pkgName && !refersToPlugin) {
        push('error', 'cordis.yml', `插件行未引用包名 ${pkgName}（id/name/path）`)
      }
    } else if (doc !== undefined) {
      push('error', 'cordis.yml', '内容应为插件行列表（数组）')
    }
  }

  // 5. tsconfig.json / vitest.config.ts 存在且字段正确
  const tsconfigPath = join(pluginDir, 'tsconfig.json')
  if (!existsSync(tsconfigPath)) {
    push('error', 'tsconfig', '缺少 tsconfig.json')
  } else {
    try {
      const tsconfig = JSON.parse(readUtf8(tsconfigPath)) as Record<string, unknown>
      if (typeof tsconfig.compilerOptions !== 'object' || tsconfig.compilerOptions === null) {
        push('error', 'tsconfig', 'tsconfig.json 缺少 compilerOptions')
      }
      const include = tsconfig.include
      if (!Array.isArray(include) || !include.includes('src')) {
        push('warn', 'tsconfig', '建议 include 覆盖 src/')
      }
    } catch (err) {
      push('error', 'tsconfig', `JSON 解析失败：${(err as Error).message}`)
    }
  }
  if (!existsSync(join(pluginDir, 'vitest.config.ts'))) {
    push('error', 'tests', '缺少 vitest.config.ts（测试运行入口）')
  }

  // 6. 源码存在
  const srcDir = join(pluginDir, 'src')
  if (!existsSync(srcDir) || !statSync(srcDir).isDirectory()) {
    push('error', 'structure', '缺少 src/ 目录')
  } else if (!existsSync(join(srcDir, 'index.ts'))) {
    push('error', 'structure', '缺少 src/index.ts（Cordis 插件入口）')
  }

  // 7. 源码 import 检查 / 世界专名 / canonical writer 标识
  const worldTerms = options.worldTerms && options.worldTerms.length > 0 ? options.worldTerms : DEFAULT_WORLD_TERMS
  const codeFiles = listCodeFiles(pluginDir)
  sourceFileCount = codeFiles.length
  for (const file of codeFiles) {
    const rel = relPath(file)
    const raw = readUtf8(file)
    for (const hit of scanImports(raw)) {
      if (isForbiddenSpecifier(hit.specifier)) {
        push('error', 'imports', `import 了 DSH 内部/外部路径：${hit.specifier}`, rel)
      }
    }
    for (const term of worldTerms) {
      const re = new RegExp(`\\b${escapeRegExp(term)}\\b`, 'i')
      if (re.test(raw)) {
        push('error', 'content', `代码中出现世界专名「${term}」（规则数据应来自内容包 rule-data）`, rel)
      }
    }
    for (const pattern of CANONICAL_WRITER_PATTERNS) {
      if (pattern.re.test(raw)) {
        push('error', 'writer', `命中 ${pattern.label} 标识（插件不得写 canonical）`, rel)
      }
    }
  }

  // 8. 测试可运行（结构检查）
  for (const sub of ['unit', 'contract']) {
    const dir = join(pluginDir, 'tests', sub)
    if (!existsSync(dir) || !statSync(dir).isDirectory()) {
      push('error', 'tests', `缺少 tests/${sub}/ 目录`)
    } else if (!listFiles(dir).some((f) => f.endsWith('.test.ts'))) {
      push('error', 'tests', `tests/${sub}/ 下没有 *.test.ts`)
    }
  }
  if (!existsSync(join(pluginDir, 'tests', 'fixtures'))) {
    push('warn', 'tests', '缺少 tests/fixtures/ 目录（建议提供规则数据夹具）')
  }

  // 9. README 双语存在
  for (const f of ['README.md', 'README.zh.md']) {
    const p = join(pluginDir, f)
    if (!existsSync(p) || !readUtf8(p).trim()) {
      push('error', 'readme', `缺少 ${f}（要求中英双语 README）`)
    }
  }

  // 10. 可选：实际运行 npm test
  if (options.runTests) {
    runPluginTests(pluginDir, push)
  }

  return { pluginDir, issues, sourceFileCount }
}

interface ImportHit {
  specifier: string
}

/** 扫描 import/export-from/require 的模块说明符。 */
export function scanImports(content: string): ImportHit[] {
  const hits: ImportHit[] = []
  const re = /(?:^|\n)\s*(?:import|export)\s+(?:type\s+)?(?:[^"'\n]*?\s+from\s+)?["']([^"']+)["']/gm
  for (const m of content.matchAll(re)) hits.push({ specifier: m[1] })
  const reqRe = /\brequire\s*\(\s*["']([^"']+)["']\s*\)/g
  for (const m of content.matchAll(reqRe)) hits.push({ specifier: m[1] })
  return hits
}

function isForbiddenSpecifier(specifier: string): boolean {
  if (specifier.startsWith('@deepseek-ai/dsh-')) {
    return !PLUGIN_SDK_IMPORT_PREFIXES.some((p) => specifier.startsWith(p))
  }
  if (specifier.includes('worldforge')) return true
  if (/^[A-Za-z]:[\\/]/.test(specifier) || specifier.startsWith('/') || specifier.startsWith('\\\\')) return true
  return false
}

function runPluginTests(pluginDir: string, push: Push): void {
  const res = spawnSync('npm', ['test'], {
    cwd: pluginDir,
    encoding: 'utf8',
    timeout: 120_000,
    // Windows 上 npm 是 .cmd，需经 shell 解析
    shell: process.platform === 'win32',
  })
  if (res.error) {
    push('error', 'run', `无法运行 npm test：${(res.error as Error).message}`)
    return
  }
  if (res.status !== 0) {
    push('error', 'run', `npm test 失败（exit ${res.status ?? '信号终止'}）`)
  }
}

/** 递归列出 src/ 与 tests/ 下的 .ts 文件。 */
function listCodeFiles(pluginDir: string): string[] {
  const out: string[] = []
  for (const sub of ['src', 'tests']) {
    const dir = join(pluginDir, sub)
    if (!existsSync(dir) || !statSync(dir).isDirectory()) continue
    for (const f of listFiles(dir)) {
      if (extname(f) === '.ts') out.push(f)
    }
  }
  return out
}

/** 递归列出目录下所有非隐藏文件。 */
function listFiles(dir: string): string[] {
  const out: string[] = []
  for (const entry of readdirSync(dir)) {
    if (entry.startsWith('.')) continue
    const p = join(dir, entry)
    if (statSync(p).isDirectory()) out.push(...listFiles(p))
    else out.push(p)
  }
  return out
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}
