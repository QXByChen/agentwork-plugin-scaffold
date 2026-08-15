import { existsSync, readdirSync, statSync } from 'node:fs'
import { basename, extname, join, relative } from 'node:path'
import { parse as yamlParse } from 'yaml'
import { DIR_TO_TYPE, ID_RE, NAMESPACE_RE, PACK_TOP_LEVEL, SOURCE_DIRS } from '../core/constants.ts'
import type { SourceType } from '../core/constants.ts'
import { readUtf8, splitFrontMatter } from '../core/yaml.ts'
import { scanForbidden } from '../core/forbidden.ts'
import { validateWithSchema } from '../core/schema.ts'
import { validateReviewedSnapshots } from './reviewed.ts'

export type IssueLevel = 'error' | 'warn'

export interface ValidationIssue {
  level: IssueLevel
  /** 校验分组：path / pack.yaml / structure / source / refs / forbidden */
  scope: string
  /** 相对 pack 根的文件路径（如有） */
  file?: string
  message: string
}

export interface PackValidationReport {
  packDir: string
  issues: ValidationIssue[]
  /** 已扫描的 source 文件数 */
  sourceFileCount: number
}

export function hasErrors(report: PackValidationReport): boolean {
  return report.issues.some((i) => i.level === 'error')
}

export interface ValidatePackOptions {
  /** 是否校验 reviewed/ 快照信封（默认 true；compile 重建 compiled 时传 false） */
  checkReviewed?: boolean
}

type Push = (level: IssueLevel, scope: string, message: string, file?: string) => void

/** 按 content-format.md 校验一个内容包目录。 */
export function validatePack(packDir: string, options: ValidatePackOptions = {}): PackValidationReport {
  const checkReviewed = options.checkReviewed !== false
  const issues: ValidationIssue[] = []
  let sourceFileCount = 0

  const push: Push = (level, scope, message, file) => {
    const issue: ValidationIssue = { level, scope, message }
    if (file !== undefined) issue.file = file
    issues.push(issue)
  }

  // 1. 目录存在性
  if (!existsSync(packDir) || !statSync(packDir).isDirectory()) {
    push('error', 'path', `目录不存在或不是目录：${packDir}`)
    return { packDir, issues, sourceFileCount }
  }

  const relPath = (p: string) => relative(packDir, p).replace(/\\/g, '/')
  const packName = basename(packDir)

  // 2. pack.yaml
  const packYamlPath = join(packDir, 'pack.yaml')
  if (!existsSync(packYamlPath)) {
    push('error', 'pack.yaml', '缺少 pack.yaml')
  } else {
    let packData: unknown
    try {
      packData = yamlParse(readUtf8(packYamlPath))
    } catch (err) {
      push('error', 'pack.yaml', `YAML 解析失败：${(err as Error).message}`)
    }
    if (packData !== undefined) {
      for (const s of validateWithSchema('pack', packData)) {
        push('error', 'pack.yaml', `pack.yaml${s.path === '/' ? '' : s.path}：${s.message}`)
      }
      const rec = packData as Record<string, unknown>
      if (typeof rec.namespace === 'string') {
        if (rec.namespace !== packName) {
          push('error', 'pack.yaml', `namespace（${rec.namespace}）与目录名（${packName}）不一致`)
        } else if (!NAMESPACE_RE.test(rec.namespace)) {
          push('error', 'pack.yaml', `namespace 非法：${rec.namespace}（需匹配 ^[a-z][a-z0-9-]{1,31}$）`)
        }
      }
    }
  }

  // 3. 顶层条目
  for (const entry of readdirSync(packDir)) {
    if (entry.startsWith('.')) continue
    if (!PACK_TOP_LEVEL.includes(entry)) {
      push('error', 'structure', `未知顶层条目：${entry}`)
    }
  }
  const sourceDir = join(packDir, 'source')
  if (existsSync(sourceDir) && !statSync(sourceDir).isDirectory()) {
    push('error', 'structure', 'source 应为目录')
  }
  if (!existsSync(sourceDir)) {
    push('error', 'structure', '缺少 source/ 目录')
  } else if (statSync(sourceDir).isDirectory()) {
    for (const entry of readdirSync(sourceDir)) {
      if (entry.startsWith('.')) continue
      const p = join(sourceDir, entry)
      if (statSync(p).isDirectory()) {
        if (!SOURCE_DIRS.includes(entry)) push('error', 'structure', `source/ 下未知目录：${entry}`)
      } else {
        push('error', 'structure', `source/ 下不允许直接放文件：${entry}`)
      }
    }
  }

  // 4. source 文件：front-matter / 类型专属字段 / 禁止内容
  const seenIds = new Map<string, string>()
  if (existsSync(sourceDir) && statSync(sourceDir).isDirectory()) {
    for (const typeDir of SOURCE_DIRS) {
      const dir = join(sourceDir, typeDir)
      if (!existsSync(dir) || !statSync(dir).isDirectory()) continue
      for (const file of listFiles(dir)) {
        sourceFileCount++
        validateSourceFile(file, packDir, packName, DIR_TO_TYPE[typeDir] as SourceType, push, seenIds)
      }
    }
  }

  // 5. reviewed/ 与 candidates/：禁止内容扫描（快照结构校验见 validateReviewedSnapshots）
  for (const sub of ['reviewed', 'candidates']) {
    const dir = join(packDir, sub)
    if (!existsSync(dir)) {
      push('warn', 'structure', `缺少 ${sub}/ 目录（提交策略要求提交，可稍后生成）`)
      continue
    }
    if (!statSync(dir).isDirectory()) {
      push('error', 'structure', `${sub} 应为目录`)
      continue
    }
    for (const file of listFiles(dir)) {
      const ext = extname(file).toLowerCase()
      if (!['.md', '.yaml', '.yml', '.json', '.txt'].includes(ext)) continue
      // reviewed/snapshots/*.json 的禁止内容扫描由 reviewed 信封校验负责，避免重复报告
      if (checkReviewed && ext === '.json' && file.startsWith(join(packDir, 'reviewed', 'snapshots'))) continue
      let raw: string
      try {
        raw = readUtf8(file)
      } catch {
        continue
      }
      // 包级 README（reviewed/README.md 等）是说明文档而非 source 内容文档，允许代码块
      const isReadme = basename(file).startsWith('README') && ext === '.md'
      for (const hit of scanForbidden(raw, { codeFenceAllowed: isReadme })) {
        push('error', 'forbidden', `命中禁止内容「${hit.pattern.label}」：${truncate(hit.match, 40)}`, relPath(file))
      }
    }
  }

  // 6. reviewed/ 快照信封校验（design 第五节第 5 条：reviewStatus: approved + content hash）
  if (checkReviewed) {
    const reviewedReport = validateReviewedSnapshots(packDir)
    for (const issue of reviewedReport.issues) {
      issues.push({ level: issue.level, scope: `reviewed`, file: issue.file, message: issue.message })
    }
  }

  return { packDir, issues, sourceFileCount }
}

function validateSourceFile(
  filePath: string,
  packDir: string,
  packName: string,
  expectedType: SourceType,
  push: Push,
  seenIds: Map<string, string>,
): void {
  const fileRel = relative(packDir, filePath).replace(/\\/g, '/')
  const ext = extname(filePath).toLowerCase()
  if (ext !== '.md' && ext !== '.yaml' && ext !== '.yml') {
    push('error', 'source', `不支持的文件类型：${ext || '(无扩展名)'}`, fileRel)
    return
  }

  let raw: string
  try {
    raw = readUtf8(filePath)
  } catch (err) {
    push('error', 'source', `读取失败：${(err as Error).message}`, fileRel)
    return
  }

  // 禁止内容：脚本 / 代码块 / 绝对路径 / 外部 include
  for (const hit of scanForbidden(raw)) {
    push('error', 'forbidden', `命中禁止内容「${hit.pattern.label}」：${truncate(hit.match, 40)}`, fileRel)
  }

  // 解析 front-matter（.md）或纯 YAML（.yaml / .yml）
  let data: unknown
  if (ext === '.md') {
    let fm
    try {
      fm = splitFrontMatter(raw)
    } catch (err) {
      push('error', 'source', `front-matter YAML 解析失败：${(err as Error).message}`, fileRel)
      return
    }
    if (!fm) {
      push('error', 'source', '缺少 front-matter（文件必须以 --- 开头）', fileRel)
      return
    }
    data = fm.data
    if (!fm.body.trim()) push('warn', 'source', '正文为空（文字类文档应含 Markdown 正文）', fileRel)
  } else {
    try {
      data = yamlParse(raw)
    } catch (err) {
      push('error', 'source', `YAML 解析失败：${(err as Error).message}`, fileRel)
      return
    }
  }

  if (typeof data !== 'object' || data === null || Array.isArray(data)) {
    push('error', 'source', '文档内容必须是 YAML 映射（object）', fileRel)
    return
  }
  const rec = data as Record<string, unknown>

  // 类型专属字段 schema
  for (const s of validateWithSchema(expectedType, data)) {
    push('error', 'source', `schema${s.path === '/' ? '' : s.path}：${s.message}`, fileRel)
  }

  // type 与所在目录一致
  const actualType = typeof rec.type === 'string' ? rec.type : undefined
  if (actualType !== expectedType) {
    push('error', 'source', `type（${actualType ?? '(缺失)'}）与目录不一致，应为 ${expectedType}`, fileRel)
  }

  // id：格式 / namespace 前缀 / 文件名末段一致 / 唯一
  const id = typeof rec.id === 'string' ? rec.id : undefined
  if (id !== undefined) {
    if (!ID_RE.test(id)) push('error', 'source', `id 格式非法（应为 <namespace>/<type>/<name>）：${id}`, fileRel)
    if (!id.startsWith(`${packName}/`)) {
      push('error', 'source', `id 必须以 namespace「${packName}/」开头：${id}`, fileRel)
    }
    const stem = basename(filePath, ext)
    const lastSeg = id.split('/').pop()
    if (lastSeg !== stem) push('error', 'source', `文件名（${stem}）与 id 末段（${lastSeg}）不一致`, fileRel)
    const prev = seenIds.get(id)
    if (prev) push('error', 'source', `重复 id：${id}（已存在于 ${prev}）`, fileRel)
    else seenIds.set(id, fileRel)
  }

  // refs：只允许内部 id，不允许路径 / URL
  const refs = rec.refs
  if (Array.isArray(refs)) {
    for (const r of refs) {
      if (typeof r !== 'string') {
        push('error', 'refs', 'refs 项必须是字符串', fileRel)
        continue
      }
      if (!ID_RE.test(r)) push('error', 'refs', `refs 只允许内部 id（<namespace>/<type>/<name>），不允许路径/URL：${r}`, fileRel)
    }
  }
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

function truncate(s: string, n: number): string {
  const oneLine = s.replace(/\s+/g, ' ').trim()
  return oneLine.length > n ? `${oneLine.slice(0, n)}…` : oneLine
}
