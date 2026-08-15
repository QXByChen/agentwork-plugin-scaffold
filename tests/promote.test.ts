import { describe, expect, it } from 'vitest'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { compilePack } from '../src/core/compile.ts'
import { promotePack } from '../src/commands/promote.ts'
import { computeStateHash, deriveSceneId } from '../src/core/hash.ts'
import { validateReviewedSnapshots, validateSnapshotShape } from '../src/validate/reviewed.ts'
import { validatePack } from '../src/validate/pack.ts'
import { copyTree, fixtureKalanPath, makeTempDir } from './helpers.ts'

/** 拷贝一份 kalan fixture 到临时目录。 */
function copyKalan(): string {
  const packDir = join(makeTempDir(), 'kalan')
  copyTree(fixtureKalanPath(), packDir)
  return packDir
}

function compileErrors(packDir: string): string[] {
  return compilePack(packDir).issues.filter((i) => i.level === 'error').map((e) => `${e.scope} ${e.file ?? ''} ${e.message}`)
}

/** 读取 kalan 现有（M3 审定）reviewed 快照的 actorProfiles。 */
function m3ActorProfiles(packDir: string): Record<string, Record<string, unknown>> {
  const reviewed = JSON.parse(
    readFileSync(join(packDir, 'reviewed', 'snapshots', 'kalan-scene-border-town-0.1.0.json'), 'utf8'),
  ) as Record<string, unknown>
  const snapshot = reviewed.snapshot as Record<string, unknown>
  return (snapshot.actorProfiles ?? {}) as Record<string, Record<string, unknown>>
}

/**
 * 把 M3 审定 actorProfiles 的 identity/goals/privateState/publicState/secrets
 * 补进对应 character front-matter（模拟会话 C 的内容补齐），返回 M3 profiles。
 */
function enrichKalanCharacters(packDir: string): Record<string, Record<string, unknown>> {
  const profiles = m3ActorProfiles(packDir)
  for (const [ref, profile] of Object.entries(profiles)) {
    const name = ref.split('/').pop() as string
    const identity = profile.identity as Record<string, unknown>
    const cognition = profile.cognition as Record<string, unknown>
    const fields = [
      'identity:',
      `  name: ${yamlQuote(identity.name)}`,
      `  role: ${yamlQuote(identity.role)}`,
      `  publicDescription: ${yamlQuote(identity.publicDescription)}`,
      'goals:',
      ...(cognition.goals as string[]).map((g) => `  - ${yamlQuote(g)}`),
      `privateState: ${JSON.stringify(cognition.privateState)}`,
      `publicState: ${JSON.stringify(cognition.publicState)}`,
      'secrets:',
      ...(cognition.secrets as string[]).map((s) => `  - ${yamlQuote(s)}`),
    ].join('\n')
    const file = join(packDir, 'source', 'characters', `${name}.md`)
    writeFileSync(file, readFileSync(file, 'utf8').replace('\n---\n', `\n${fields}\n---\n`))
  }
  return profiles
}

function yamlQuote(v: unknown): string {
  return JSON.stringify(String(v))
}

describe('compile — source → compiled 重建', () => {
  it('kalan 编译成功并生成各形态', () => {
    const pack = copyKalan()
    const report = compilePack(pack)
    expect(report.issues.filter((i) => i.level === 'error')).toEqual([])
    expect(report.written.sort()).toEqual([
      'characters/blacksmith.json',
      'characters/innkeeper.json',
      'characters/player-template.json',
      'rules/ember-magic.json',
      'scenes/border-town.json',
      'styles/default-prose.json',
    ])
    expect(report.skipped.sort()).toEqual(['source/regions/border-town.md', 'source/world/overview.md'])
    for (const f of report.written) {
      expect(existsSync(join(pack, 'compiled', f)), `缺少 compiled/${f}`).toBe(true)
    }
  })

  it('场景快照：sceneId 派生、provenance pending、populationTemplates 转 map', () => {
    const pack = copyKalan()
    compilePack(pack)
    const scene = JSON.parse(readFileSync(join(pack, 'compiled', 'scenes', 'border-town.json'), 'utf8')) as Record<string, unknown>
    expect(scene.schemaVersion).toBe('1')
    expect(scene.sceneId).toBe(deriveSceneId('kalan', '0.1.0'))
    expect((scene.provenance as Record<string, unknown>).reviewStatus).toBe('pending')
    const templates = scene.populationTemplates as Record<string, unknown>
    expect(Object.keys(templates)).toContain('kalan/template/townsfolk')
    expect((templates['kalan/template/townsfolk'] as Record<string, unknown>).templateRef).toBe('kalan/template/townsfolk')
    const npcRefs = scene.fixedNpcRefs as Array<Record<string, unknown>>
    expect(npcRefs.some((n) => n.npcRef === 'kalan/character/innkeeper')).toBe(true)
  })

  it('编译幂等：重复编译产出相同字节', () => {
    const pack = copyKalan()
    compilePack(pack)
    const first = readFileSync(join(pack, 'compiled', 'scenes', 'border-town.json'), 'utf8')
    compilePack(pack)
    const second = readFileSync(join(pack, 'compiled', 'scenes', 'border-town.json'), 'utf8')
    expect(second).toBe(first)
  })

  it('source 有错误时不写任何 compiled', () => {
    const pack = copyKalan()
    writeFileSync(join(pack, 'source/world/overview.md'), '# 无 front-matter\n')
    const report = compilePack(pack)
    expect(report.issues.filter((i) => i.level === 'error').length).toBeGreaterThan(0)
    expect(report.written).toEqual([])
  })
})

describe('compile — actorProfiles（M4-B2）', () => {
  it('character 缺审定档案字段时 warn 列出清单且不生成 actorProfiles', () => {
    const pack = copyKalan()
    const report = compilePack(pack)
    const warns = report.issues.filter((i) => i.level === 'warn' && i.message.includes('actorProfiles 必需字段'))
    // innkeeper 与 blacksmith 均缺 identity/goals/privateState/secrets
    expect(warns.length).toBeGreaterThanOrEqual(2)
    expect(warns.some((w) => w.message.includes('identity'))).toBe(true)
    expect(warns.some((w) => w.message.includes('goals'))).toBe(true)
    expect(warns.some((w) => w.message.includes('privateState'))).toBe(true)
    expect(warns.some((w) => w.message.includes('secrets'))).toBe(true)
    const scene = JSON.parse(readFileSync(join(pack, 'compiled', 'scenes', 'border-town.json'), 'utf8')) as Record<string, unknown>
    expect(scene.actorProfiles).toBeUndefined()
  })

  it('补齐字段后 actorProfiles 与 M3 审定快照语义一致（键集/identity/knowledge 等）', () => {
    const pack = copyKalan()
    const m3Profiles = enrichKalanCharacters(pack)
    const report = compilePack(pack)
    expect(report.issues.filter((i) => i.level === 'error')).toEqual([])
    const scene = JSON.parse(readFileSync(join(pack, 'compiled', 'scenes', 'border-town.json'), 'utf8')) as Record<string, unknown>
    expect(scene.actorProfiles).toEqual(m3Profiles)
    // 键集一致
    expect(Object.keys(scene.actorProfiles as object).sort()).toEqual(Object.keys(m3Profiles).sort())
    // 逐 profile 字段语义一致
    for (const [ref, profile] of Object.entries(m3Profiles)) {
      const got = (scene.actorProfiles as Record<string, Record<string, unknown>>)[ref]
      expect(got.identity).toEqual(profile.identity)
      expect(got.cognition).toEqual(profile.cognition)
    }
  })

  it('补齐字段后编译仍幂等（actorProfiles 字节一致）', () => {
    const pack = copyKalan()
    enrichKalanCharacters(pack)
    compilePack(pack)
    const first = readFileSync(join(pack, 'compiled', 'scenes', 'border-town.json'), 'utf8')
    compilePack(pack)
    const second = readFileSync(join(pack, 'compiled', 'scenes', 'border-town.json'), 'utf8')
    expect(second).toBe(first)
  })

  it('补齐字段后 promote 重出的 reviewed 快照与 M3 审定快照 actorProfiles 语义一致且 validate reviewed 通过', () => {
    const pack = copyKalan()
    const m3Profiles = enrichKalanCharacters(pack)
    compilePack(pack)
    const promoted = promotePack(pack, { force: true })
    expect(promoted.issues.filter((i) => i.level === 'error')).toEqual([])
    expect(promoted.written).toEqual(['reviewed/snapshots/kalan-scene-border-town-0.1.0.json'])
    const reEnvelope = JSON.parse(
      readFileSync(join(pack, 'reviewed', 'snapshots', 'kalan-scene-border-town-0.1.0.json'), 'utf8'),
    ) as Record<string, unknown>
    const reSnapshot = reEnvelope.snapshot as Record<string, unknown>
    expect(reSnapshot.actorProfiles).toEqual(m3Profiles)
    const report = validateReviewedSnapshots(pack)
    expect(report.issues.filter((i) => i.level === 'error')).toEqual([])
  })

  it('fixedNpcRef 无对应 character 文档时 warn 且不生成该 profile', () => {
    const pack = copyKalan()
    enrichKalanCharacters(pack)
    rmSync(join(pack, 'source', 'characters', 'blacksmith.md'))
    const report = compilePack(pack)
    expect(report.issues.some((i) => i.level === 'warn' && i.message.includes('没有对应的 source/characters 文档'))).toBe(true)
    const scene = JSON.parse(readFileSync(join(pack, 'compiled', 'scenes', 'border-town.json'), 'utf8')) as Record<string, unknown>
    const profiles = scene.actorProfiles as Record<string, unknown>
    expect(profiles['kalan/character/innkeeper']).toBeDefined()
    expect(profiles['kalan/character/blacksmith']).toBeUndefined()
  })

  it('补齐字段后的包通过 validate pack（审定档案字段可选）', () => {
    const pack = copyKalan()
    enrichKalanCharacters(pack)
    const report = validatePack(pack, { checkReviewed: false })
    expect(report.issues.filter((i) => i.level === 'error')).toEqual([])
  })
})

describe('promote — compiled → reviewed 信封', () => {
  it('无 compiled 时报错', () => {
    const pack = copyKalan()
    const report = promotePack(pack, { force: false })
    expect(report.issues.some((i) => i.level === 'error' && i.message.includes('compiled/scenes'))).toBe(true)
  })

  it('默认拒绝覆盖已存在审定快照，--force 覆盖', () => {
    const pack = copyKalan()
    compilePack(pack)
    const refused = promotePack(pack, { force: false })
    expect(refused.issues.some((i) => i.level === 'error' && i.message.includes('已存在'))).toBe(true)
    expect(refused.written).toEqual([])

    const forced = promotePack(pack, { force: true })
    expect(forced.issues.filter((i) => i.level === 'error')).toEqual([])
    expect(forced.written).toEqual(['reviewed/snapshots/kalan-scene-border-town-0.1.0.json'])
  })

  it('信封：contentHash 对 snapshot 计算且与重算一致', () => {
    const pack = copyKalan()
    compilePack(pack)
    promotePack(pack, { force: true })
    const envelope = JSON.parse(
      readFileSync(join(pack, 'reviewed', 'snapshots', 'kalan-scene-border-town-0.1.0.json'), 'utf8'),
    ) as Record<string, unknown>
    expect(envelope.schemaVersion).toBe('1')
    expect(computeStateHash(envelope.snapshot)).toBe(envelope.contentHash)
    expect((envelope.snapshot as Record<string, unknown>).sceneId).toBe(deriveSceneId('kalan', '0.1.0'))
    const provenance = ((envelope.snapshot as Record<string, unknown>).provenance as Record<string, unknown>)
    expect(provenance.reviewStatus).toBe('approved')
    // contentHash 不得在 snapshot 内部
    expect((envelope.snapshot as Record<string, unknown>).contentHash).toBeUndefined()
  })

  it('--scene 只 promote 指定场景；未知场景报错', () => {
    const pack = copyKalan()
    compilePack(pack)
    const report = promotePack(pack, { scene: 'border-town', force: true })
    expect(report.issues.filter((i) => i.level === 'error')).toEqual([])
    expect(report.written).toHaveLength(1)

    const miss = promotePack(pack, { scene: 'nope', force: true })
    expect(miss.issues.some((i) => i.level === 'error' && i.message.includes('没有找到场景 nope'))).toBe(true)
  })

  it('pack.yaml 缺失时报错', () => {
    const pack = copyKalan()
    mkdirSync(join(pack, 'compiled', 'scenes'), { recursive: true })
    writeFileSync(join(pack, 'compiled', 'scenes', 'x.json'), '{}')
    rmSync(join(pack, 'pack.yaml'))
    const report = promotePack(pack, { force: false })
    expect(report.issues.some((i) => i.level === 'error' && i.message.includes('pack.yaml'))).toBe(true)
  })
})

describe('validate reviewed — 信封与 provenance 校验', () => {
  it('kalan fixture 通过', () => {
    const pack = fixtureKalanPath()
    if (!existsSync(pack)) throw new Error(`找不到 kalan fixture：${pack}`)
    const report = validateReviewedSnapshots(pack)
    expect(report.issues.filter((i) => i.level === 'error')).toEqual([])
    expect(report.envelopeCount).toBe(1)
  })

  it('contentHash 不匹配报错', () => {
    const pack = copyKalan()
    const p = join(pack, 'reviewed', 'snapshots', 'kalan-scene-border-town-0.1.0.json')
    const env = JSON.parse(readFileSync(p, 'utf8')) as Record<string, unknown>
    env.contentHash = 'sha256:' + '0'.repeat(64)
    writeFileSync(p, JSON.stringify(env))
    const report = validateReviewedSnapshots(pack)
    expect(report.issues.some((i) => i.level === 'error' && i.message.includes('不匹配'))).toBe(true)
  })

  it('reviewStatus 非 approved 报错', () => {
    const pack = copyKalan()
    const p = join(pack, 'reviewed', 'snapshots', 'kalan-scene-border-town-0.1.0.json')
    const env = JSON.parse(readFileSync(p, 'utf8')) as Record<string, unknown>
    ;(env.snapshot as Record<string, unknown>).provenance = {
      sourceVersion: '0.1.0',
      exclusions: [],
      reviewStatus: 'pending',
    }
    writeFileSync(p, JSON.stringify(env))
    const report = validateReviewedSnapshots(pack)
    expect(report.issues.some((i) => i.level === 'error' && i.message.includes('reviewStatus'))).toBe(true)
  })

  it('provenance 缺失报错', () => {
    const pack = copyKalan()
    const p = join(pack, 'reviewed', 'snapshots', 'kalan-scene-border-town-0.1.0.json')
    const env = JSON.parse(readFileSync(p, 'utf8')) as Record<string, unknown>
    delete (env.snapshot as Record<string, unknown>).provenance
    writeFileSync(p, JSON.stringify(env))
    const report = validateReviewedSnapshots(pack)
    expect(report.issues.some((i) => i.level === 'error' && i.message.includes('provenance'))).toBe(true)
  })

  it('sceneId 与派生不一致报错', () => {
    const pack = copyKalan()
    const p = join(pack, 'reviewed', 'snapshots', 'kalan-scene-border-town-0.1.0.json')
    const env = JSON.parse(readFileSync(p, 'utf8')) as Record<string, unknown>
    ;(env.snapshot as Record<string, unknown>).sceneId = 'scene_' + 'a'.repeat(32)
    writeFileSync(p, JSON.stringify(env))
    const report = validateReviewedSnapshots(pack)
    expect(report.issues.some((i) => i.level === 'error' && i.message.includes('deriveSceneId'))).toBe(true)
  })

  it('重复 sceneId 报错', () => {
    const pack = copyKalan()
    const src = join(pack, 'reviewed', 'snapshots', 'kalan-scene-border-town-0.1.0.json')
    writeFileSync(join(pack, 'reviewed', 'snapshots', 'kalan-scene-border-town-0.1.1.json'), readFileSync(src))
    const report = validateReviewedSnapshots(pack)
    expect(report.issues.some((i) => i.level === 'error' && i.message.includes('重复 sceneId'))).toBe(true)
  })

  it('缺少 snapshot 对象报错', () => {
    const pack = copyKalan()
    const p = join(pack, 'reviewed', 'snapshots', 'kalan-scene-border-town-0.1.0.json')
    const env = JSON.parse(readFileSync(p, 'utf8')) as Record<string, unknown>
    delete env.snapshot
    writeFileSync(p, JSON.stringify(env))
    const report = validateReviewedSnapshots(pack)
    expect(report.issues.some((i) => i.level === 'error' && i.message.includes('snapshot'))).toBe(true)
  })

  it('validateSnapshotShape：actorProfiles 不在 fixedNpcRefs 报错', () => {
    const snapshot = {
      schemaVersion: '1',
      sceneId: deriveSceneId('t', '1'),
      sceneVersion: '1',
      namespace: 't',
      provenance: { sourceVersion: '1', exclusions: [], reviewStatus: 'approved' },
      baseline: { time: 'day', place: 'p', reachability: {} },
      populationTemplates: {},
      fixedNpcRefs: [],
      actorProfiles: {
        't/character/x': {
          schemaVersion: '1',
          actorRef: 't/character/x',
          identity: { name: 'n', role: 'r', publicDescription: 'd' },
          cognition: {
            knowledge: { known: [], unknown: [] },
            goals: [],
            relationships: {},
            privateState: {},
            publicState: {},
            secrets: [],
          },
        },
      },
    }
    const issues = validateSnapshotShape(snapshot, 't', { requireApproved: true })
    expect(issues.some((i) => i.message.includes('不在 fixedNpcRefs'))).toBe(true)
  })

  it('validate pack 集成：kalan 通过（含 reviewed 信封检查）', () => {
    const pack = fixtureKalanPath()
    if (!existsSync(pack)) throw new Error(`找不到 kalan fixture：${pack}`)
    const report = validatePack(pack)
    expect(report.issues.filter((i) => i.level === 'error')).toEqual([])
  })
})
