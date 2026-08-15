import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { basename, extname, join, relative, resolve } from 'node:path'
import { parse as yamlParse } from 'yaml'
import { readUtf8, splitFrontMatter } from '../core/yaml.ts'
import { validatePack } from '../validate/pack.ts'

export interface CandidatesArgs {
  action: 'list' | 'adopt'
  packPath?: string
  candidateFile?: string
  target?: string
}

export type CandidatesParseResult = CandidatesArgs | { error: string }

export function parseCandidatesArgs(args: string[]): CandidatesParseResult {
  const [action, ...rest] = args
  if (action !== 'list' && action !== 'adopt') {
    return { error: `未知 candidates 动作：${action ?? '(空)'}（支持 list / adopt）` }
  }
  if (action === 'list') {
    if (rest.length !== 1 || rest[0].startsWith('-')) return { error: '用法：node src/cli.ts candidates list <path>' }
    return { action, packPath: rest[0] }
  }
  // adopt
  let target: string | undefined
  const positional: string[] = []
  for (let i = 0; i < rest.length; i++) {
    const a = rest[i]
    if (a === '--target') {
      const v = rest[i + 1]
      if (v === undefined || v.startsWith('-')) return { error: '--target 缺少参数' }
      target = v
      i++
    } else if (a.startsWith('-')) {
      return { error: `未知选项：${a}` }
    } else {
      positional.push(a)
    }
  }
  if (positional.length !== 2) {
    return { error: '用法：node src/cli.ts candidates adopt <path> <candidate-file> [--target <source-rel>]' }
  }
  if (target === undefined) return { error: '缺少 --target（adopt 目标 source 文档相对路径，如 source/scenes/border-town.md）' }
  return { action, packPath: positional[0], candidateFile: positional[1], target }
}

/** `node src/cli.ts candidates <action> ...` 命令实现。 */
export function candidatesCommand(args: string[]): number {
  const parsed = parseCandidatesArgs(args)
  if ('error' in parsed) {
    console.error(`candidates 用法错误：${parsed.error}`)
    return 1
  }
  if (parsed.action === 'list') {
    return listCandidates(resolve(parsed.packPath as string))
  }
  return adoptCandidate(
    resolve(parsed.packPath as string),
    resolve(parsed.candidateFile as string),
    parsed.target as string,
  )
}

function listCandidates(packDir: string): number {
  const candidatesDir = join(packDir, 'candidates')
  if (!existsSync(candidatesDir) || !statSync(candidatesDir).isDirectory()) {
    console.error(`缺少 candidates/ 目录：${candidatesDir}`)
    return 1
  }
  const files = listFiles(candidatesDir)
  if (files.length === 0) {
    console.log(`candidates（${packDir}）：无待审阅候选`)
    return 0
  }
  console.log(`candidates（${packDir}）：`)
  for (const file of files) {
    const rel = relative(candidatesDir, file).replace(/\\/g, '/')
    console.log(`  · ${rel}${evidenceSummary(file)}`)
  }
  return 0
}

function evidenceSummary(file: string): string {
  try {
    const ext = extname(file).toLowerCase()
    const raw = readUtf8(file)
    let data: unknown
    if (ext === '.md') {
      const fm = splitFrontMatter(raw)
      if (!fm) return '（无 front-matter）'
      data = fm.data
    } else if (ext === '.json') {
      data = JSON.parse(raw)
    } else {
      data = yamlParse(raw)
    }
    if (typeof data !== 'object' || data === null) return '（无 evidence 字段）'
    const evidence = (data as Record<string, unknown>).evidence
    if (Array.isArray(evidence)) return `（evidence × ${evidence.length}）`
    if (typeof evidence === 'object' && evidence !== null) return `（evidence ${Object.keys(evidence as object).length} 项）`
    if (typeof evidence === 'string' && evidence.trim()) return '（evidence 有值）'
    return '（无 evidence 字段）'
  } catch {
    return '（解析失败）'
  }
}

function adoptCandidate(packDir: string, candidateFile: string, target: string): number {
  // 1. 候选必须在 pack 的 candidates/ 下
  const candidatesDir = join(packDir, 'candidates')
  const relCandidate = relative(candidatesDir, candidateFile).replace(/\\/g, '/')
  if (relCandidate.startsWith('..') || relCandidate.startsWith('/') || relCandidate === '') {
    console.error(`候选文件必须在 ${candidatesDir} 下：${candidateFile}`)
    return 1
  }
  if (!existsSync(candidateFile) || !statSync(candidateFile).isFile()) {
    console.error(`候选文件不存在：${candidateFile}`)
    return 1
  }
  // 2. 候选必须带 evidence 引用（无证据不 adopt，fail closed）
  const ext = extname(candidateFile).toLowerCase()
  const raw = readUtf8(candidateFile)
  let data: unknown
  try {
    if (ext === '.md') {
      const fm = splitFrontMatter(raw)
      if (!fm) {
        console.error(`候选 .md 文件缺少 front-matter（evidence 应放在 front-matter 中）：${basename(candidateFile)}`)
        return 1
      }
      data = fm.data
    } else if (ext === '.json') {
      data = JSON.parse(raw)
    } else {
      data = yamlParse(raw)
    }
  } catch (err) {
    console.error(`候选文件解析失败：${(err as Error).message}`)
    return 1
  }
  const evidence = typeof data === 'object' && data !== null ? (data as Record<string, unknown>).evidence : undefined
  const hasEvidence =
    (Array.isArray(evidence) && evidence.length > 0) ||
    (typeof evidence === 'object' && evidence !== null && !Array.isArray(evidence) && Object.keys(evidence as object).length > 0) ||
    (typeof evidence === 'string' && evidence.trim() !== '')
  if (!hasEvidence) {
    console.error(`候选缺少非空 evidence 引用（无证据不 adopt）：${basename(candidateFile)}`)
    return 1
  }
  // 3. 目标必须是 source/ 下的相对路径，不允许逃逸
  const normTarget = target.replace(/\\/g, '/')
  if (!normTarget.startsWith('source/') || normTarget.split('/').includes('..')) {
    console.error(`--target 必须是 source/ 下的相对路径：${target}`)
    return 1
  }
  const targetPath = join(packDir, normTarget)
  const existed = existsSync(targetPath)
  const backup = existed ? readFileSync(targetPath) : undefined
  // 4. 写入 source 并复验整包
  mkdirSync(join(targetPath, '..'), { recursive: true })
  writeFileSync(targetPath, raw, 'utf8')
  const report = validatePack(packDir, { checkReviewed: false })
  const errors = report.issues.filter((i) => i.level === 'error')
  if (errors.length > 0) {
    // 回滚
    if (existed && backup !== undefined) writeFileSync(targetPath, backup)
    else if (!existed) rmSync(targetPath, { force: true })
    for (const e of errors) {
      const file = e.file ? ` ${e.file}` : ''
      console.error(`  ✖ [${e.scope}]${file}：${e.message}`)
    }
    console.error(`adopt 失败：目标文档未通过 validate pack（已回滚 ${normTarget}）`)
    return 2
  }
  // 5. 候选移到 candidates/adopted/<today>/，标记已处理
  const today = formatToday()
  const adoptedDir = join(candidatesDir, 'adopted', today)
  mkdirSync(adoptedDir, { recursive: true })
  renameSync(candidateFile, join(adoptedDir, basename(candidateFile)))
  console.log(`已 adopt：${relCandidate} → ${normTarget}`)
  console.log(`候选已归档：candidates/adopted/${today}/${basename(candidateFile)}`)
  console.log(`下一步：node src/cli.ts compile ${packDir} && node src/cli.ts promote ${packDir}`)
  return 0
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

function formatToday(): string {
  const d = new Date()
  const mm = String(d.getMonth() + 1).padStart(2, '0')
  const dd = String(d.getDate()).padStart(2, '0')
  return `${d.getFullYear()}-${mm}-${dd}`
}
