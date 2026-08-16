/**
 * compile：source → compiled 确定性重建。
 * 按 docs/content-format.md 第四节：scene → SceneSnapshot JSON（含
 * actorProfiles，由 source/characters 按 actor 契约生成）、
 * character → ActorTemplate JSON、rule-data → 规则数据 JSON、
 * style-profile → 文风 JSON；world/region/faction 无机器形态，跳过。
 * 编译是纯函数投影：相同 source 永远得到相同 compiled（可重建、可比较 hash）。
 */
import { existsSync, mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { basename, extname, join, relative } from 'node:path'
import { parse as yamlParse } from 'yaml'
import { DIR_TO_TYPE, SOURCE_DIRS } from './constants.ts'
import type { SourceType } from './constants.ts'
import { deriveSceneId } from './hash.ts'
import { readUtf8, splitFrontMatter } from './yaml.ts'
import { validatePack } from '../validate/pack.ts'
import type { ValidationIssue } from '../validate/pack.ts'

export interface CompileReport {
  packDir: string
  issues: ValidationIssue[]
  /** 已写入的 compiled 相对路径 */
  written: string[]
  /** 跳过（无机器形态）的 source 相对路径 */
  skipped: string[]
}

export function hasCompileErrors(report: CompileReport): boolean {
  return report.issues.some((i) => i.level === 'error')
}

/** character 源文档索引：actorRef → { data, 相对路径 }。 */
interface CharacterSource {
  data: Record<string, unknown>
  file: string
}

/** `compile <pack-path>`：校验 source 后重建 compiled/。 */
export function compilePack(packDir: string): CompileReport {
  const issues: ValidationIssue[] = []
  const written: string[] = []
  const skipped: string[] = []

  // 先整体校验 pack（compiled 重建不依赖 reviewed，跳过 reviewed 检查）
  const base = validatePack(packDir, { checkReviewed: false })
  issues.push(...base.issues)
  if (base.issues.some((i) => i.level === 'error')) {
    return { packDir, issues, written, skipped }
  }

  const relPath = (p: string) => relative(packDir, p).replace(/\\/g, '/')
  let namespace = ''
  try {
    const rec = yamlParse(readUtf8(join(packDir, 'pack.yaml'))) as Record<string, unknown>
    if (typeof rec.namespace === 'string') namespace = rec.namespace
  } catch {
    // pack.yaml 已在 validatePack 中解析过，此处不会失败
  }

  const sourceDir = join(packDir, 'source')

  // 预收集 characters（actorRef → 源文档），供 scene 编译生成 actorProfiles
  const characters = new Map<string, CharacterSource>()
  const charactersDir = join(sourceDir, 'characters')
  if (existsSync(charactersDir) && statSync(charactersDir).isDirectory()) {
    for (const file of listFiles(charactersDir)) {
      const ext = extname(file).toLowerCase()
      if (ext !== '.md' && ext !== '.yaml' && ext !== '.yml') continue
      const data = parseSourceData(file, ext)
      if (data === undefined) continue
      const actorRef = typeof data.actorRef === 'string' ? data.actorRef : undefined
      if (actorRef) characters.set(actorRef, { data, file: relPath(file) })
    }
  }

  const outputs = new Map<string, unknown>()
  for (const typeDir of SOURCE_DIRS) {
    const dir = join(sourceDir, typeDir)
    if (!existsSync(dir) || !statSync(dir).isDirectory()) continue
    const type = DIR_TO_TYPE[typeDir] as SourceType
    for (const file of listFiles(dir)) {
      const ext = extname(file).toLowerCase()
      if (ext !== '.md' && ext !== '.yaml' && ext !== '.yml') continue
      const stem = basename(file, ext)
      const rel = relPath(file)
      if (type === 'world' || type === 'region' || type === 'faction') {
        skipped.push(rel)
        continue
      }
      const data = parseSourceData(file, ext)
      if (data === undefined) continue
      let compiled: unknown
      try {
        compiled = buildCompiled(type, data, namespace, characters, issues)
      } catch (err) {
        issues.push({ level: 'error', scope: 'compile', file: rel, message: (err as Error).message })
        continue
      }
      const dest = compiledPathFor(type, stem)
      outputs.set(dest, compiled)
      written.push(dest)
    }
  }

  if (issues.some((i) => i.level === 'error')) {
    return { packDir, issues, written: [], skipped }
  }

  // 全部构建成功后才落盘（compiled/ 为生成产物，整体重建）
  const compiledDir = join(packDir, 'compiled')
  rmSync(compiledDir, { recursive: true, force: true })
  mkdirSync(compiledDir, { recursive: true })
  for (const [dest, value] of outputs) {
    const abs = join(compiledDir, dest)
    mkdirSync(join(compiledDir, dirname(dest)), { recursive: true })
    writeFileSync(abs, `${JSON.stringify(value, null, 2)}\n`, 'utf8')
  }

  return { packDir, issues, written, skipped }
}

function parseSourceData(file: string, ext: string): Record<string, unknown> | undefined {
  const raw = readUtf8(file)
  let data: unknown
  if (ext === '.md') {
    const fm = splitFrontMatter(raw)
    if (!fm) return undefined
    data = fm.data
  } else {
    data = yamlParse(raw)
  }
  if (typeof data !== 'object' || data === null || Array.isArray(data)) return undefined
  return data as Record<string, unknown>
}

function compiledPathFor(type: SourceType, stem: string): string {
  switch (type) {
    case 'scene':
      return `scenes/${stem}.json`
    case 'character':
      return `characters/${stem}.json`
    case 'rule-data':
      return `rules/${stem}.json`
    case 'style-profile':
      return `styles/${stem}.json`
    default:
      throw new Error(`无 compiled 形态的 type：${type}`)
  }
}

function buildCompiled(
  type: SourceType,
  data: Record<string, unknown>,
  namespace: string,
  characters: Map<string, CharacterSource>,
  issues: ValidationIssue[],
): unknown {
  switch (type) {
    case 'scene':
      return buildSceneSnapshot(data, namespace, characters, issues)
    case 'character':
      return buildActorTemplate(data, namespace)
    case 'rule-data':
      return buildRuleData(data, namespace)
    case 'style-profile':
      return buildStyleProfile(data, namespace)
    default:
      throw new Error(`无 compiled 形态的 type：${type}`)
  }
}

function stringField(data: Record<string, unknown>, field: string): string {
  const v = data[field]
  if (typeof v !== 'string' || v.trim() === '') {
    throw new Error(`缺少字符串字段 ${field}`)
  }
  return v
}

/**
 * scene → SceneSnapshot（sceneId 由 deriveSceneId 派生，reviewStatus: pending）。
 * actorProfiles：对 fixedNpcRefs 中每个 npcRef，找到 source/characters 文档，
 * 按 actor 契约生成 ActorCognitionProfile；缺少 identity/goals/privateState/
 * secrets 任一字段时不生成该 profile，并在 issues 中列出缺失字段清单
 * （由内容作者补充 front-matter 后重新 compile，不得用正文猜测填充）。
 * @param data - scene front-matter。
 * @param namespace - pack namespace。
 * @param characters - character 源文档索引（actorRef → 文档）。
 * @param issues - 编译报告收集器（追加 warn）。
 */
export function buildSceneSnapshot(
  data: Record<string, unknown>,
  namespace: string,
  characters: Map<string, CharacterSource>,
  issues: ValidationIssue[],
): Record<string, unknown> {
  const sceneVersion = stringField(data, 'sceneVersion')
  const provenance = data.provenance
  if (typeof provenance !== 'object' || provenance === null || Array.isArray(provenance)) {
    throw new Error('缺少 provenance（sourceVersion/exclusions）')
  }
  const p = provenance as Record<string, unknown>
  const baseline = data.baseline
  if (typeof baseline !== 'object' || baseline === null || Array.isArray(baseline)) {
    throw new Error('缺少 baseline（time/place/reachability）')
  }
  const templatesRaw = data.populationTemplates
  if (!Array.isArray(templatesRaw)) {
    throw new Error('populationTemplates 必须是数组')
  }
  const populationTemplates: Record<string, unknown> = {}
  for (const item of templatesRaw) {
    if (typeof item !== 'object' || item === null || Array.isArray(item)) {
      throw new Error('populationTemplates 项必须是对象')
    }
    const t = item as Record<string, unknown>
    const ref = t.templateRef
    if (typeof ref !== 'string' || ref.trim() === '') {
      throw new Error('populationTemplates 项缺少 templateRef')
    }
    if (populationTemplates[ref] !== undefined) {
      throw new Error(`重复的 populationTemplates templateRef：${ref}`)
    }
    populationTemplates[ref] = t
  }
  const npcRefs = data.fixedNpcRefs
  if (!Array.isArray(npcRefs)) {
    throw new Error('fixedNpcRefs 必须是数组')
  }
  for (const item of npcRefs) {
    if (typeof item !== 'object' || item === null || Array.isArray(item)) {
      throw new Error('fixedNpcRefs 项必须是对象（npcRef + seed）')
    }
    const r = item as Record<string, unknown>
    if (typeof r.npcRef !== 'string' || r.npcRef.trim() === '') throw new Error('fixedNpcRefs 项缺少 npcRef')
    if (typeof r.seed !== 'string' || r.seed.trim() === '') throw new Error('fixedNpcRefs 项缺少 seed')
  }

  const actorProfiles: Record<string, unknown> = {}
  for (const item of npcRefs) {
    const npcRef = (item as Record<string, unknown>).npcRef as string
    const char = characters.get(npcRef)
    if (char === undefined) {
      issues.push({
        level: 'warn',
        scope: 'compile',
        message: `fixedNpcRef ${npcRef} 没有对应的 source/characters 文档，不生成 actorProfile`,
      })
      continue
    }
    const missing = missingProfileFields(char.data)
    if (missing.length > 0) {
      issues.push({
        level: 'warn',
        scope: 'compile',
        file: char.file,
        message: `缺少 actorProfiles 必需字段（请在 front-matter 补充后重新 compile）：${missing.join(', ')}`,
      })
      continue
    }
    actorProfiles[npcRef] = buildActorProfile(npcRef, char.data)
  }

  return {
    schemaVersion: '1',
    sceneId: deriveSceneId(namespace, sceneVersion),
    sceneVersion,
    namespace,
    provenance: {
      sourceVersion: stringField(p, 'sourceVersion'),
      exclusions: p.exclusions,
      reviewStatus: 'pending',
    },
    baseline,
    populationTemplates,
    fixedNpcRefs: npcRefs,
    ...(Object.keys(actorProfiles).length > 0 ? { actorProfiles } : {}),
  }
}

/** actorProfiles 必需字段：identity（name/role/publicDescription）、goals、privateState、secrets。 */
function missingProfileFields(d: Record<string, unknown>): string[] {
  const missing: string[] = []
  const identity = d.identity
  if (typeof identity !== 'object' || identity === null || Array.isArray(identity)) {
    missing.push('identity')
  } else {
    const id = identity as Record<string, unknown>
    for (const f of ['name', 'role']) {
      if (typeof id[f] !== 'string' || (id[f] as string).trim() === '') missing.push(`identity.${f}`)
    }
    if (typeof id.publicDescription !== 'string') missing.push('identity.publicDescription')
  }
  if (!Array.isArray(d.goals) || (d.goals as unknown[]).some((g) => typeof g !== 'string')) missing.push('goals')
  if (typeof d.privateState !== 'object' || d.privateState === null || Array.isArray(d.privateState)) missing.push('privateState')
  if (!Array.isArray(d.secrets) || (d.secrets as unknown[]).some((s) => typeof s !== 'string')) missing.push('secrets')
  return missing
}

/** 按 actor 契约生成 ActorCognitionProfile（publicState 缺省编译为 state）。 */
function buildActorProfile(npcRef: string, d: Record<string, unknown>): Record<string, unknown> {
  return {
    schemaVersion: '1',
    actorRef: npcRef,
    identity: d.identity,
    cognition: {
      knowledge: d.knowledge,
      goals: d.goals,
      relationships: d.relationships,
      privateState: d.privateState,
      publicState: d.publicState !== undefined ? d.publicState : d.state,
      secrets: d.secrets,
    },
  }
}

/** character → ActorTemplate（front-matter 结构化投影）。 */
export function buildActorTemplate(data: Record<string, unknown>, namespace: string): Record<string, unknown> {
  const provenance = data.provenance
  if (typeof provenance !== 'object' || provenance === null || Array.isArray(provenance)) {
    throw new Error('缺少 provenance（sourceVersion/exclusions）')
  }
  const p = provenance as Record<string, unknown>
  return {
    schemaVersion: '1',
    sourceId: stringField(data, 'id'),
    namespace,
    actorRef: stringField(data, 'actorRef'),
    tier: stringField(data, 'tier'),
    templateRef: stringField(data, 'templateRef'),
    scene: stringField(data, 'scene'),
    knowledge: data.knowledge,
    relationships: data.relationships,
    state: data.state,
    provenance: {
      sourceVersion: stringField(p, 'sourceVersion'),
      exclusions: p.exclusions,
    },
  }
}
/** rule-data → 规则数据 JSON（front-matter 字段 + rules + data（如有））。 */
export function buildRuleData(data: Record<string, unknown>, namespace: string): Record<string, unknown> {
  const provenance = data.provenance
  if (typeof provenance !== 'object' || provenance === null || Array.isArray(provenance)) {
    throw new Error('缺少 provenance（sourceVersion/exclusions）')
  }
  const p = provenance as Record<string, unknown>
  if (!Array.isArray(data.rules)) {
    throw new Error('rules 必须是数组')
  }
  const hasData = data.data !== undefined
  if (hasData) {
    const d = data.data
    if (typeof d !== 'object' || d === null || Array.isArray(d)) {
      throw new Error('data 必须是对象（确定性 YAML 参数表，不得为标量或数组）')
    }
  }
  return {
    schemaVersion: '1',
    sourceId: stringField(data, 'id'),
    namespace,
    provenance: {
      sourceVersion: stringField(p, 'sourceVersion'),
      exclusions: p.exclusions,
    },
    updated: stringField(data, 'updated'),
    rules: data.rules,
    ...(hasData ? { data: data.data } : {}),
  }
}

/** style-profile → 文风 JSON。 */
export function buildStyleProfile(data: Record<string, unknown>, namespace: string): Record<string, unknown> {
  const provenance = data.provenance
  if (typeof provenance !== 'object' || provenance === null || Array.isArray(provenance)) {
    throw new Error('缺少 provenance（sourceVersion/exclusions）')
  }
  const p = provenance as Record<string, unknown>
  return {
    schemaVersion: '1',
    sourceId: stringField(data, 'id'),
    namespace,
    provenance: {
      sourceVersion: stringField(p, 'sourceVersion'),
      exclusions: p.exclusions,
    },
    updated: stringField(data, 'updated'),
    person: stringField(data, 'person'),
    tense: stringField(data, 'tense'),
    sentence: stringField(data, 'sentence'),
    forbidden: data.forbidden,
    qualityTags: data.qualityTags,
    examples: data.examples,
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

function dirname(p: string): string {
  const idx = p.lastIndexOf('/')
  return idx === -1 ? '' : p.slice(0, idx)
}
