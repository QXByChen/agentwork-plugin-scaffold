/**
 * reviewed 快照信封校验：按 docs/content-format.md 第四节——
 * 信封结构（schemaVersion + snapshot + contentHash）、contentHash 对
 * snapshot 重算、snapshot 结构与 provenance 完整性。与 worldforge
 * validateSceneSnapshot / loadSceneSnapshot 的 fail-closed 口径一致。
 */
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { parse as yamlParse } from 'yaml'
import { CONTENT_HASH_RE, computeStateHash, deriveSceneId } from '../core/hash.ts'
import { scanForbidden } from '../core/forbidden.ts'
import { readUtf8 } from '../core/yaml.ts'

export type IssueLevel = 'error' | 'warn'

export interface ReviewedIssue {
  level: IssueLevel
  /** 校验分组：path / envelope / snapshot / provenance / content / cross */
  scope: string
  /** 相对 pack 根的文件路径（如有） */
  file?: string
  message: string
}

export interface ReviewedValidationReport {
  packDir: string
  issues: ReviewedIssue[]
  envelopeCount: number
}

export function hasErrors(report: ReviewedValidationReport): boolean {
  return report.issues.some((i) => i.level === 'error')
}

type Push = (level: IssueLevel, scope: string, message: string, file?: string) => void

/** 校验 pack 的 reviewed/snapshots/ 下所有信封。 */
export function validateReviewedSnapshots(packDir: string): ReviewedValidationReport {
  const issues: ReviewedIssue[] = []
  let envelopeCount = 0

  const push: Push = (level, scope, message, file) => {
    const issue: ReviewedIssue = { level, scope, message }
    if (file !== undefined) issue.file = file
    issues.push(issue)
  }

  const snapshotsDir = join(packDir, 'reviewed', 'snapshots')
  if (!existsSync(snapshotsDir) || !statSync(snapshotsDir).isDirectory()) {
    push('warn', 'path', '无 reviewed/snapshots/ 目录（尚未生成审定快照）')
    return { packDir, issues, envelopeCount }
  }

  let namespace: string | undefined
  const packYamlPath = join(packDir, 'pack.yaml')
  if (existsSync(packYamlPath)) {
    try {
      const rec = yamlParse(readUtf8(packYamlPath)) as Record<string, unknown>
      if (typeof rec.namespace === 'string') namespace = rec.namespace
    } catch {
      // pack.yaml 解析错误由 validate pack 报告；这里跳过一致性检查
    }
  }

  const seenSceneIds = new Map<string, string>()
  for (const file of readdirSync(snapshotsDir)) {
    if (!file.endsWith('.json')) continue
    envelopeCount++
    const abs = join(snapshotsDir, file)
    const rel = `reviewed/snapshots/${file}`
    const raw = readUtf8(abs)
    for (const hit of scanForbidden(raw)) {
      push('error', 'content', `命中禁止内容「${hit.pattern.label}」：${truncate(hit.match, 40)}`, rel)
    }
    let envelope: unknown
    try {
      envelope = JSON.parse(raw)
    } catch (err) {
      push('error', 'envelope', `JSON 解析失败：${(err as Error).message}`, rel)
      continue
    }
    if (typeof envelope !== 'object' || envelope === null || Array.isArray(envelope)) {
      push('error', 'envelope', '信封必须是 JSON 对象', rel)
      continue
    }
    const env = envelope as Record<string, unknown>
    if (env.schemaVersion !== '1') {
      push('error', 'envelope', `外层 schemaVersion 必须为 "1"，实际：${JSON.stringify(env.schemaVersion)}`, rel)
    }
    if (typeof env.contentHash !== 'string' || !CONTENT_HASH_RE.test(env.contentHash)) {
      push('error', 'envelope', `contentHash 缺失或格式非法（应为 sha256:<64 hex>）：${String(env.contentHash)}`, rel)
    }
    const snapshot = env.snapshot
    if (typeof snapshot !== 'object' || snapshot === null || Array.isArray(snapshot)) {
      push('error', 'envelope', '缺少 snapshot 对象（contentHash 不得放在 snapshot 内部）', rel)
      continue
    }
    // contentHash 对 snapshot 对象重算
    if (typeof env.contentHash === 'string' && CONTENT_HASH_RE.test(env.contentHash)) {
      const computed = computeStateHash(snapshot)
      if (computed !== env.contentHash) {
        push('error', 'envelope', `contentHash 不匹配：重算 ${computed} ≠ 声明 ${env.contentHash}`, rel)
      }
    }
    const rec = snapshot as Record<string, unknown>
    for (const s of validateSnapshotShape(rec, namespace, { requireApproved: true })) {
      push('error', s.scope, s.message, rel)
    }
    // 文件名约定：<namespace>-scene-<name>-<version>.json
    if (!new RegExp(`^${escapeRegExp(snapshotNamespace(rec) ?? '.+')}-scene-.+-.+\.json$`).test(file)) {
      push('warn', 'cross', `文件名不符合 <namespace>-scene-<name>-<version>.json 约定：${file}`, rel)
    }
    // sceneId 唯一
    if (typeof rec.sceneId === 'string') {
      const prev = seenSceneIds.get(rec.sceneId)
      if (prev) push('error', 'cross', `重复 sceneId：${rec.sceneId}（已存在于 ${prev}）`, rel)
      else seenSceneIds.set(rec.sceneId, rel)
    }
  }

  if (envelopeCount === 0) {
    push('warn', 'path', 'reviewed/snapshots/ 下没有 .json 快照')
  }
  return { packDir, issues, envelopeCount }
}

function snapshotNamespace(snapshot: Record<string, unknown>): string | undefined {
  return typeof snapshot.namespace === 'string' ? snapshot.namespace : undefined
}

export interface SnapshotShapeIssue {
  scope: string
  message: string
}

export interface SnapshotShapeOptions {
  /** 是否要求 reviewStatus === 'approved'（validate reviewed 用）；promote 允许 pending */
  requireApproved: boolean
  /** 是否校验 sceneId 派生一致性 */
  checkSceneIdDerivation?: boolean
}

/**
 * 校验 SceneSnapshot 形状：schemaVersion、sceneId 派生、namespace、
 * provenance、baseline、populationTemplates、fixedNpcRefs、actorProfiles。
 * 与 worldforge validateSceneSnapshot 的结构口径一致（scaffold 自包含实现）。
 * @param snapshot - 待校验快照。
 * @param expectedNamespace - pack.yaml 的 namespace（不一致时报错）。
 * @param options - 校验选项。
 * @returns 问题列表（空数组 = 通过）。
 */
export function validateSnapshotShape(
  snapshot: Record<string, unknown>,
  expectedNamespace: string | undefined,
  options: SnapshotShapeOptions,
): SnapshotShapeIssue[] {
  const issues: SnapshotShapeIssue[] = []
  const err = (scope: string, message: string) => issues.push({ scope, message })

  if (snapshot.schemaVersion !== '1') {
    err('snapshot', `snapshot.schemaVersion 必须为 "1"，实际：${JSON.stringify(snapshot.schemaVersion)}`)
  }
  if (typeof snapshot.sceneVersion !== 'string' || snapshot.sceneVersion.trim() === '') {
    err('snapshot', 'snapshot.sceneVersion 必须是非空字符串')
  }
  if (typeof snapshot.namespace !== 'string' || snapshot.namespace.trim() === '') {
    err('snapshot', 'snapshot.namespace 必须是非空字符串')
  }
  if (expectedNamespace !== undefined && snapshot.namespace !== expectedNamespace) {
    err('snapshot', `snapshot.namespace（${String(snapshot.namespace)}）与 pack.yaml（${expectedNamespace}）不一致`)
  }
  if (typeof snapshot.sceneId !== 'string' || snapshot.sceneId.trim() === '') {
    err('snapshot', 'snapshot.sceneId 必须是非空字符串')
  }
  const sceneVersion = typeof snapshot.sceneVersion === 'string' ? snapshot.sceneVersion : undefined
  const namespace = typeof snapshot.namespace === 'string' ? snapshot.namespace : undefined
  const sceneId = typeof snapshot.sceneId === 'string' ? snapshot.sceneId : undefined
  if (options.checkSceneIdDerivation !== false && sceneVersion && namespace && sceneId) {
    const derived = deriveSceneId(namespace, sceneVersion)
    if (sceneId !== derived) {
      err('snapshot', `sceneId（${sceneId}）与 deriveSceneId(namespace, sceneVersion)（${derived}）不一致`)
    }
  }

  const provenance = snapshot.provenance
  if (typeof provenance !== 'object' || provenance === null || Array.isArray(provenance)) {
    err('provenance', '缺少 provenance 对象（sourceVersion + exclusions + reviewStatus）')
  } else {
    const p = provenance as Record<string, unknown>
    if (typeof p.sourceVersion !== 'string' || p.sourceVersion.trim() === '') {
      err('provenance', 'provenance.sourceVersion 必须是非空字符串')
    }
    if (!Array.isArray(p.exclusions) || (p.exclusions as unknown[]).some((e) => typeof e !== 'string')) {
      err('provenance', 'provenance.exclusions 必须是字符串数组')
    }
    const allowed = options.requireApproved ? ['approved'] : ['approved', 'pending']
    if (!allowed.includes(p.reviewStatus as string)) {
      err('provenance', `provenance.reviewStatus 必须为 ${JSON.stringify(options.requireApproved ? 'approved' : 'approved/pending')}，实际：${JSON.stringify(p.reviewStatus)}`)
    }
  }

  const baseline = snapshot.baseline
  if (typeof baseline !== 'object' || baseline === null || Array.isArray(baseline)) {
    err('snapshot', '缺少 baseline 对象（time/place/reachability）')
  } else {
    const b = baseline as Record<string, unknown>
    if (typeof b.time !== 'string' || b.time.trim() === '') err('snapshot', 'baseline.time 必须是非空字符串')
    if (typeof b.place !== 'string' || b.place.trim() === '') err('snapshot', 'baseline.place 必须是非空字符串')
    const reach = b.reachability
    if (typeof reach !== 'object' || reach === null || Array.isArray(reach)) {
      err('snapshot', 'baseline.reachability 必须是对象（键 → 地点字符串）')
    } else if (Object.values(reach as Record<string, unknown>).some((v) => typeof v !== 'string')) {
      err('snapshot', 'baseline.reachability 的值必须是字符串')
    }
  }

  const templates = snapshot.populationTemplates
  if (typeof templates !== 'object' || templates === null || Array.isArray(templates)) {
    err('snapshot', 'populationTemplates 必须是对象（键 → 模板对象）')
  } else {
    for (const [key, value] of Object.entries(templates as Record<string, unknown>)) {
      if (typeof value !== 'object' || value === null || Array.isArray(value)) {
        err('snapshot', `populationTemplates[${key}] 必须是对象`)
        continue
      }
      const t = value as Record<string, unknown>
      if (t.templateRef !== key) {
        err('snapshot', `populationTemplates[${key}].templateRef（${JSON.stringify(t.templateRef)}）与键不一致`)
      }
      if (typeof t.background !== 'string' || t.background.trim() === '') {
        err('snapshot', `populationTemplates[${key}].background 必须是非空字符串`)
      }
      for (const field of ['occupations', 'appearance', 'commonKnowledge']) {
        const arr = t[field]
        if (!Array.isArray(arr) || (arr as unknown[]).some((v) => typeof v !== 'string')) {
          err('snapshot', `populationTemplates[${key}].${field} 必须是字符串数组`)
        }
      }
    }
  }

  const npcRefs = snapshot.fixedNpcRefs
  if (!Array.isArray(npcRefs)) {
    err('snapshot', 'fixedNpcRefs 必须是数组')
  } else {
    for (const item of npcRefs) {
      if (typeof item !== 'object' || item === null || Array.isArray(item)) {
        err('snapshot', 'fixedNpcRefs 项必须是对象（npcRef + seed）')
        continue
      }
      const r = item as Record<string, unknown>
      if (typeof r.npcRef !== 'string' || r.npcRef.trim() === '') err('snapshot', 'fixedNpcRefs 项 npcRef 必须是非空字符串')
      if (typeof r.seed !== 'string' || r.seed.trim() === '') err('snapshot', 'fixedNpcRefs 项 seed 必须是非空字符串')
    }
  }

  const profiles = snapshot.actorProfiles
  if (profiles !== undefined) {
    if (typeof profiles !== 'object' || profiles === null || Array.isArray(profiles)) {
      err('snapshot', 'actorProfiles 必须是对象（键 → 认知档案）')
    } else {
      const fixedRefs = new Set(
        (Array.isArray(npcRefs) ? npcRefs : []).map((item) => {
          const r = item as Record<string, unknown>
          return typeof r.npcRef === 'string' ? r.npcRef : ''
        }),
      )
      for (const [actorRef, profile] of Object.entries(profiles as Record<string, unknown>)) {
        if (!fixedRefs.has(actorRef)) {
          err('snapshot', `actorProfiles[${actorRef}] 不在 fixedNpcRefs 中`)
        }
        if (typeof profile !== 'object' || profile === null || Array.isArray(profile)) {
          err('snapshot', `actorProfiles[${actorRef}] 必须是对象`)
          continue
        }
        const p = profile as Record<string, unknown>
        if (p.schemaVersion !== '1') err('snapshot', `actorProfiles[${actorRef}].schemaVersion 必须为 "1"`)
        if (p.actorRef !== actorRef) err('snapshot', `actorProfiles[${actorRef}].actorRef（${JSON.stringify(p.actorRef)}）与键不一致`)
        const identity = p.identity
        if (typeof identity !== 'object' || identity === null || Array.isArray(identity)) {
          err('snapshot', `actorProfiles[${actorRef}] 缺少 identity（name/role/publicDescription）`)
        } else {
          const id = identity as Record<string, unknown>
          if (typeof id.name !== 'string' || id.name.trim() === '') err('snapshot', `actorProfiles[${actorRef}].identity.name 必须是非空字符串`)
          if (typeof id.role !== 'string' || id.role.trim() === '') err('snapshot', `actorProfiles[${actorRef}].identity.role 必须是非空字符串`)
          if (typeof id.publicDescription !== 'string') err('snapshot', `actorProfiles[${actorRef}].identity.publicDescription 必须是字符串`)
        }
        const cognition = p.cognition
        if (typeof cognition !== 'object' || cognition === null || Array.isArray(cognition)) {
          err('snapshot', `actorProfiles[${actorRef}] 缺少 cognition`)
        } else {
          const c = cognition as Record<string, unknown>
          const knowledge = c.knowledge
          if (typeof knowledge !== 'object' || knowledge === null || Array.isArray(knowledge)) {
            err('snapshot', `actorProfiles[${actorRef}].cognition.knowledge 必须是对象（known/unknown）`)
          } else {
            const k = knowledge as Record<string, unknown>
            for (const field of ['known', 'unknown']) {
              const arr = k[field]
              if (!Array.isArray(arr) || (arr as unknown[]).some((v) => typeof v !== 'string')) {
                err('snapshot', `actorProfiles[${actorRef}].cognition.knowledge.${field} 必须是字符串数组`)
              }
            }
          }
          if (!Array.isArray(c.goals) || (c.goals as unknown[]).some((v) => typeof v !== 'string')) {
            err('snapshot', `actorProfiles[${actorRef}].cognition.goals 必须是字符串数组`)
          }
          const relationships = c.relationships
          if (typeof relationships !== 'object' || relationships === null || Array.isArray(relationships)) {
            err('snapshot', `actorProfiles[${actorRef}].cognition.relationships 必须是对象`)
          } else if (Object.values(relationships as Record<string, unknown>).some((v) => typeof v !== 'string')) {
            err('snapshot', `actorProfiles[${actorRef}].cognition.relationships 的值必须是字符串`)
          }
          for (const field of ['privateState', 'publicState']) {
            const s = c[field]
            if (typeof s !== 'object' || s === null || Array.isArray(s)) {
              err('snapshot', `actorProfiles[${actorRef}].cognition.${field} 必须是普通对象`)
            }
          }
          if (!Array.isArray(c.secrets) || (c.secrets as unknown[]).some((v) => typeof v !== 'string')) {
            err('snapshot', `actorProfiles[${actorRef}].cognition.secrets 必须是字符串数组`)
          }
        }
      }
    }
  }

  return issues
}

function truncate(s: string, n: number): string {
  const oneLine = s.replace(/\s+/g, ' ').trim()
  return oneLine.length > n ? `${oneLine.slice(0, n)}…` : oneLine
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}
