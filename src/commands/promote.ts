import { existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { basename, join, resolve } from 'node:path'
import { parse as yamlParse } from 'yaml'
import { computeStateHash } from '../core/hash.ts'
import { scanForbidden } from '../core/forbidden.ts'
import { readUtf8 } from '../core/yaml.ts'
import { validateSnapshotShape } from '../validate/reviewed.ts'
import type { ValidationIssue } from '../validate/pack.ts'

export interface PromoteArgs {
  path?: string
  /** 只 promote 指定场景（source 文件 stem） */
  scene?: string
  force: boolean
}

export type PromoteParseResult = PromoteArgs | { error: string }

export function parsePromoteArgs(args: string[]): PromoteParseResult {
  const parsed: PromoteArgs = { force: false }
  const positional: string[] = []
  for (let i = 0; i < args.length; i++) {
    const a = args[i]
    if (a === '--scene') {
      const v = args[i + 1]
      if (v === undefined || v.startsWith('-')) return { error: '--scene 缺少场景名参数' }
      parsed.scene = v
      i++
    } else if (a === '--force') {
      parsed.force = true
    } else if (a.startsWith('-')) {
      return { error: `未知选项：${a}` }
    } else {
      positional.push(a)
    }
  }
  if (positional.length !== 1) return { error: '需要且仅需要一个内容包路径参数' }
  parsed.path = positional[0]
  return parsed
}

export interface PromoteReport {
  packDir: string
  issues: ValidationIssue[]
  written: string[]
}

/** `node src/cli.ts promote <path>`：compiled/scenes → reviewed 信封。 */
export function promoteCommand(args: string[]): number {
  const parsed = parsePromoteArgs(args)
  if ('error' in parsed) {
    console.error(`promote 用法错误：${parsed.error}`)
    console.error('用法：node src/cli.ts promote <path> [--scene <name>] [--force]')
    return 1
  }
  const packDir = resolve(parsed.path as string)
  const report = promotePack(packDir, {
    scene: parsed.scene,
    force: parsed.force,
  })
  printPromoteReport(report)
  return report.issues.some((i) => i.level === 'error') ? 2 : 0
}

export function promotePack(
  packDir: string,
  options: { scene?: string; force: boolean },
): PromoteReport {
  const issues: ValidationIssue[] = []
  const written: string[] = []

  const packYamlPath = join(packDir, 'pack.yaml')
  if (!existsSync(packYamlPath)) {
    issues.push({ level: 'error', scope: 'pack.yaml', message: '缺少 pack.yaml' })
    return { packDir, issues, written }
  }
  let namespace = ''
  try {
    const rec = yamlParse(readUtf8(packYamlPath)) as Record<string, unknown>
    if (typeof rec.namespace !== 'string' || rec.namespace.trim() === '') {
      issues.push({ level: 'error', scope: 'pack.yaml', message: 'pack.yaml 缺少 namespace' })
      return { packDir, issues, written }
    }
    namespace = rec.namespace
  } catch (err) {
    issues.push({ level: 'error', scope: 'pack.yaml', message: `YAML 解析失败：${(err as Error).message}` })
    return { packDir, issues, written }
  }

  const scenesDir = join(packDir, 'compiled', 'scenes')
  if (!existsSync(scenesDir) || !statSync(scenesDir).isDirectory()) {
    issues.push({ level: 'error', scope: 'compiled', message: '缺少 compiled/scenes/（请先运行 compile）' })
    return { packDir, issues, written }
  }
  const sceneFiles = readdirSync(scenesDir)
    .filter((f) => f.endsWith('.json'))
    .sort()
  if (sceneFiles.length === 0) {
    issues.push({ level: 'error', scope: 'compiled', message: 'compiled/scenes/ 下没有场景快照' })
    return { packDir, issues, written }
  }

  const snapshotsDir = join(packDir, 'reviewed', 'snapshots')
  let matched = 0
  for (const file of sceneFiles) {
    const stem = basename(file, '.json')
    if (options.scene !== undefined && options.scene !== stem) continue
    matched++
    const rel = `compiled/scenes/${file}`
    const raw = readUtf8(join(scenesDir, file))
    for (const hit of scanForbidden(raw)) {
      issues.push({ level: 'error', scope: 'forbidden', file: rel, message: `命中禁止内容「${hit.pattern.label}」：${truncate(hit.match, 40)}` })
    }
    let snapshot: unknown
    try {
      snapshot = JSON.parse(raw)
    } catch (err) {
      issues.push({ level: 'error', scope: 'envelope', file: rel, message: `JSON 解析失败：${(err as Error).message}` })
      continue
    }
    if (typeof snapshot !== 'object' || snapshot === null || Array.isArray(snapshot)) {
      issues.push({ level: 'error', scope: 'envelope', file: rel, message: '快照必须是 JSON 对象' })
      continue
    }
    const rec = snapshot as Record<string, unknown>
    for (const s of validateSnapshotShape(rec, namespace, { requireApproved: false, checkSceneIdDerivation: true })) {
      issues.push({ level: 'error', scope: s.scope, file: rel, message: s.message })
    }
    if (issues.some((i) => i.level === 'error' && i.file === rel)) continue

    // 置为 approved 并计算 contentHash（对 snapshot 对象，不放 snapshot 内部）
    const provenance = rec.provenance as Record<string, unknown>
    provenance.reviewStatus = 'approved'
    const envelope = {
      schemaVersion: '1',
      snapshot: rec,
      contentHash: computeStateHash(rec),
    }
    const sceneVersion = rec.sceneVersion as string
    const dest = `${namespace}-scene-${stem}-${sceneVersion}.json`
    const destPath = join(snapshotsDir, dest)
    if (existsSync(destPath) && !options.force) {
      issues.push({
        level: 'error',
        scope: 'reviewed',
        file: `reviewed/snapshots/${dest}`,
        message: `审定快照已存在（保护已审阅内容，确认覆盖请加 --force）：${dest}`,
      })
      continue
    }
    mkdirSync(snapshotsDir, { recursive: true })
    writeFileSync(destPath, `${JSON.stringify(envelope, null, 2)}\n`, 'utf8')
    written.push(`reviewed/snapshots/${dest}`)
  }

  if (options.scene !== undefined && matched === 0) {
    issues.push({ level: 'error', scope: 'compiled', message: `没有找到场景 ${options.scene}（compiled/scenes/ 下的文件 stem）` })
  }
  return { packDir, issues, written }
}

function printPromoteReport(report: PromoteReport): void {
  const { packDir, issues, written } = report
  const errors = issues.filter((i) => i.level === 'error')
  console.log(`审阅 promote：${packDir}`)
  for (const issue of issues) {
    const file = issue.file ? ` ${issue.file}` : ''
    console.log(`  ✖ [${issue.scope}]${file}：${issue.message}`)
  }
  for (const w of written) {
    console.log(`  ✔ 已生成审定快照：${w}`)
  }
  console.log(
    errors.length
      ? `promote 结果：失败（${errors.length} 个错误，已生成 ${written.length} 个信封）`
      : `promote 结果：成功（已生成 ${written.length} 个信封）`,
  )
}

function truncate(s: string, n: number): string {
  const oneLine = s.replace(/\s+/g, ' ').trim()
  return oneLine.length > n ? `${oneLine.slice(0, n)}…` : oneLine
}
