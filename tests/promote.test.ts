import { describe, expect, it } from 'vitest'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { compilePack } from '../src/core/compile.ts'
import { promotePack } from '../src/commands/promote.ts'
import { computeStateHash, deriveSceneId } from '../src/core/hash.ts'
import { validateReviewedSnapshots, validateSnapshotShape } from '../src/validate/reviewed.ts'
import { validatePack } from '../src/validate/pack.ts'
import { copyTree, fixtureKalanPath, makeTempDir } from './helpers.ts'

/** fixture namespace（kalan-test-fixture，测试夹具包） */
const NS = 'kalan-test-fixture'
const SCENE_SNAPSHOT = 'kalan-test-fixture-scene-border-town-0.1.0.json'

/** 拷贝一份 kalan-test-fixture 到临时目录（目录名必须与 namespace 一致）。 */
function copyKalan(): string {
  const packDir = join(makeTempDir(), NS)
  copyTree(fixtureKalanPath(), packDir)
  return packDir
}

function compileErrors(packDir: string): string[] {
  return compilePack(packDir).issues.filter((i) => i.level === 'error').map((e) => `${e.scope} ${e.file ?? ''} ${e.message}`)
}

/** 读取 kalan-test-fixture 审定快照的 actorProfiles。 */
function reviewedActorProfiles(packDir: string): Record<string, Record<string, unknown>> {
  const reviewed = JSON.parse(
    readFileSync(join(packDir, 'reviewed', 'snapshots', SCENE_SNAPSHOT), 'utf8'),
  ) as Record<string, unknown>
  const snapshot = reviewed.snapshot as Record<string, unknown>
  return (snapshot.actorProfiles ?? {}) as Record<string, Record<string, unknown>>
}

/** 从 character front-matter 删除审定档案块（identity/goals/privateState/publicState/secrets）。 */
function stripActorProfileFields(packDir: string): void {
  for (const name of ['innkeeper', 'blacksmith']) {
    const file = join(packDir, 'source', 'characters', `${name}.md`)
    const lines = readFileSync(file, 'utf8').split('\n')
    const fmEnd = lines.indexOf('---', 1)
    if (fmEnd < 0) throw new Error(`front-matter 边界缺失：${file}`)
    const kept: string[] = []
    let skip = false
    for (let i = 1; i < fmEnd; i++) {
      const line = lines[i]
      if (/^(identity|goals|privateState|publicState|secrets):/.test(line)) {
        skip = true
        continue
      }
      if (skip) {
        if (/^\S/.test(line)) skip = false
        else continue
      }
      kept.push(line)
    }
    writeFileSync(file, [...lines.slice(0, 1), ...kept, ...lines.slice(fmEnd)].join('\n'))
  }
}

describe('compile — source → compiled 重建', () => {
  it('kalan-test-fixture 编译成功并生成各形态', () => {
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
    expect(scene.sceneId).toBe(deriveSceneId(NS, '0.1.0'))
    expect((scene.provenance as Record<string, unknown>).reviewStatus).toBe('pending')
    const templates = scene.populationTemplates as Record<string, unknown>
    expect(Object.keys(templates)).toContain(`${NS}/template/townsfolk`)
    expect((templates[`${NS}/template/townsfolk`] as Record<string, unknown>).templateRef).toBe(`${NS}/template/townsfolk`)
    const npcRefs = scene.fixedNpcRefs as Array<Record<string, unknown>>
    expect(npcRefs.some((n) => n.npcRef === `${NS}/character/innkeeper`)).toBe(true)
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

describe('compile — rule-data data 参数表', () => {
  const RULE_WITH_DATA = `id: ${NS}/rule/core
type: rule-data
schemaVersion: 1
status: draft
tags: [${NS}, rule, core]
provenance: { sourceVersion: "0.1.0", exclusions: [] }
updated: 2026-08-16
rules:
  - id: rank-tier-gate
    description: 阶位不等于社会身份
    appliesTo: [character]
    constraints: []
data:
  tiers:
    - { tier: 0, name: 不入流, range: [1, 10], scale: 个人/房间 }
  d100Check:
    difficulty: { routine: 30, professional: 50, hard: 70 }
    resultBands:
      - { min: 25, name: 升华成功 }
      - { max: -25, name: 灾难失败 }
  tensionD100:
    "1-15": 威胁逼近
    "96-100": 稀有发现
`

  it('data 随 rules 一同进入 compiled 投影（确定性、幂等）', () => {
    const pack = copyKalan()
    writeFileSync(join(pack, 'source', 'rules', 'core.yaml'), RULE_WITH_DATA)
    const report = compilePack(pack)
    expect(report.issues.filter((i) => i.level === 'error')).toEqual([])
    const compiled = JSON.parse(readFileSync(join(pack, 'compiled', 'rules', 'core.json'), 'utf8')) as Record<string, unknown>
    expect(compiled.sourceId).toBe(`${NS}/rule/core`)
    expect(compiled.rules).toEqual([{ id: 'rank-tier-gate', description: '阶位不等于社会身份', appliesTo: ['character'], constraints: [] }])
    expect(compiled.data).toEqual({
      tiers: [{ tier: 0, name: '不入流', range: [1, 10], scale: '个人/房间' }],
      d100Check: { difficulty: { routine: 30, professional: 50, hard: 70 }, resultBands: [{ min: 25, name: '升华成功' }, { max: -25, name: '灾难失败' }] },
      tensionD100: { '1-15': '威胁逼近', '96-100': '稀有发现' },
    })
    // 幂等：重复编译字节一致
    compilePack(pack)
    const again = readFileSync(join(pack, 'compiled', 'rules', 'core.json'), 'utf8')
    expect(again).toBe(JSON.stringify(compiled, null, 2) + '\n')
  })

  it('无 data 的 rule-data 行为不变（compiled 不出现 data 键）', () => {
    const pack = copyKalan()
    compilePack(pack)
    const ember = JSON.parse(readFileSync(join(pack, 'compiled', 'rules', 'ember-magic.json'), 'utf8')) as Record<string, unknown>
    expect(ember.rules).toBeDefined()
    expect(ember.data).toBeUndefined()
  })

  it('data 非法（标量）时校验失败且编译不写文件', () => {
    const pack = copyKalan()
    writeFileSync(join(pack, 'source', 'rules', 'core.yaml'), RULE_WITH_DATA.replace('data:', 'data: 42'))
    const report = compilePack(pack)
    expect(report.issues.some((i) => i.level === 'error' && i.message.includes('data'))).toBe(true)
    expect(report.written).toEqual([])
  })

  it('data 非法（数组）时校验失败（fail-closed）', () => {
    const pack = copyKalan()
    writeFileSync(join(pack, 'source', 'rules', 'core.yaml'), RULE_WITH_DATA.replace('data:', 'data: [1, 2, 3]'))
    const report = compilePack(pack)
    expect(report.issues.some((i) => i.level === 'error' && i.message.includes('data'))).toBe(true)
  })
})

describe('compile — actorProfiles（M4-B2）', () => {
  it('character 缺审定档案字段时 warn 列出清单且不生成 actorProfiles', () => {
    const pack = copyKalan()
    stripActorProfileFields(pack)
    const report = compilePack(pack)
    const warns = report.issues.filter((i) => i.level === 'warn' && i.message.includes('actorProfiles 必需字段'))
    expect(warns.length).toBeGreaterThanOrEqual(2)
    expect(warns.some((w) => w.message.includes('identity'))).toBe(true)
    expect(warns.some((w) => w.message.includes('goals'))).toBe(true)
    expect(warns.some((w) => w.message.includes('privateState'))).toBe(true)
    expect(warns.some((w) => w.message.includes('secrets'))).toBe(true)
    const scene = JSON.parse(readFileSync(join(pack, 'compiled', 'scenes', 'border-town.json'), 'utf8')) as Record<string, unknown>
    expect(scene.actorProfiles).toBeUndefined()
  })

  it('source 已含审定档案字段时 actorProfiles 与审定快照一致（键集/identity/knowledge 等）', () => {
    const pack = copyKalan()
    const mProfiles = reviewedActorProfiles(pack)
    const report = compilePack(pack)
    expect(report.issues.filter((i) => i.level === 'error')).toEqual([])
    const scene = JSON.parse(readFileSync(join(pack, 'compiled', 'scenes', 'border-town.json'), 'utf8')) as Record<string, unknown>
    expect(scene.actorProfiles).toEqual(mProfiles)
    expect(Object.keys(scene.actorProfiles as object).sort()).toEqual(Object.keys(mProfiles).sort())
    for (const [ref, profile] of Object.entries(mProfiles)) {
      const got = (scene.actorProfiles as Record<string, Record<string, unknown>>)[ref]
      expect(got.identity).toEqual(profile.identity)
      expect(got.cognition).toEqual(profile.cognition)
    }
  })

  it('actorProfiles 编译仍幂等（字节一致）', () => {
    const pack = copyKalan()
    compilePack(pack)
    const first = readFileSync(join(pack, 'compiled', 'scenes', 'border-town.json'), 'utf8')
    compilePack(pack)
    const second = readFileSync(join(pack, 'compiled', 'scenes', 'border-town.json'), 'utf8')
    expect(second).toBe(first)
  })

  it('promote 重出的审定快照与现有快照一致且 validate reviewed 通过', () => {
    const pack = copyKalan()
    compilePack(pack)
    const promoted = promotePack(pack, { force: true })
    expect(promoted.issues.filter((i) => i.level === 'error')).toEqual([])
    expect(promoted.written).toEqual([`reviewed/snapshots/${SCENE_SNAPSHOT}`])
    const existing = readFileSync(join(pack, 'reviewed', 'snapshots', SCENE_SNAPSHOT), 'utf8')
    const reEnvelope = JSON.parse(existing) as Record<string, unknown>
    expect(reEnvelope.contentHash).toBe(computeStateHash(reEnvelope.snapshot))
    const report = validateReviewedSnapshots(pack)
    expect(report.issues.filter((i) => i.level === 'error')).toEqual([])
  })

  it('fixedNpcRef 无对应 character 文档时 warn 且不生成该 profile', () => {
    const pack = copyKalan()
    rmSync(join(pack, 'source', 'characters', 'blacksmith.md'))
    const report = compilePack(pack)
    expect(report.issues.some((i) => i.level === 'warn' && i.message.includes('没有对应的 source/characters 文档'))).toBe(true)
    const scene = JSON.parse(readFileSync(join(pack, 'compiled', 'scenes', 'border-town.json'), 'utf8')) as Record<string, unknown>
    const profiles = scene.actorProfiles as Record<string, unknown>
    expect(profiles[`${NS}/character/innkeeper`]).toBeDefined()
    expect(profiles[`${NS}/character/blacksmith`]).toBeUndefined()
  })

  it('包通过 validate pack（审定档案字段可选）', () => {
    const pack = copyKalan()
    const report = validatePack(pack, { checkReviewed: false })
    expect(report.issues.filter((i) => i.level === 'error')).toEqual([])
  })
})

describe('promote — compiled → reviewed 信封', () => {
  it('无 compiled 时报错', () => {
    const pack = copyKalan()
    rmSync(join(pack, 'compiled'), { recursive: true, force: true })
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
    expect(forced.written).toEqual([`reviewed/snapshots/${SCENE_SNAPSHOT}`])
  })

  it('信封：contentHash 对 snapshot 计算且与重算一致', () => {
    const pack = copyKalan()
    compilePack(pack)
    promotePack(pack, { force: true })
    const envelope = JSON.parse(
      readFileSync(join(pack, 'reviewed', 'snapshots', SCENE_SNAPSHOT), 'utf8'),
    ) as Record<string, unknown>
    expect(envelope.schemaVersion).toBe('1')
    expect(computeStateHash(envelope.snapshot)).toBe(envelope.contentHash)
    expect((envelope.snapshot as Record<string, unknown>).sceneId).toBe(deriveSceneId(NS, '0.1.0'))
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
  it('kalan-test-fixture 通过', () => {
    const pack = fixtureKalanPath()
    if (!existsSync(pack)) throw new Error(`找不到 kalan-test-fixture：${pack}`)
    const report = validateReviewedSnapshots(pack)
    expect(report.issues.filter((i) => i.level === 'error')).toEqual([])
    expect(report.envelopeCount).toBe(1)
  })

  it('contentHash 不匹配报错', () => {
    const pack = copyKalan()
    const p = join(pack, 'reviewed', 'snapshots', SCENE_SNAPSHOT)
    const env = JSON.parse(readFileSync(p, 'utf8')) as Record<string, unknown>
    env.contentHash = 'sha256:' + '0'.repeat(64)
    writeFileSync(p, JSON.stringify(env))
    const report = validateReviewedSnapshots(pack)
    expect(report.issues.some((i) => i.level === 'error' && i.message.includes('不匹配'))).toBe(true)
  })

  it('reviewStatus 非 approved 报错', () => {
    const pack = copyKalan()
    const p = join(pack, 'reviewed', 'snapshots', SCENE_SNAPSHOT)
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
    const p = join(pack, 'reviewed', 'snapshots', SCENE_SNAPSHOT)
    const env = JSON.parse(readFileSync(p, 'utf8')) as Record<string, unknown>
    delete (env.snapshot as Record<string, unknown>).provenance
    writeFileSync(p, JSON.stringify(env))
    const report = validateReviewedSnapshots(pack)
    expect(report.issues.some((i) => i.level === 'error' && i.message.includes('provenance'))).toBe(true)
  })

  it('sceneId 与派生不一致报错', () => {
    const pack = copyKalan()
    const p = join(pack, 'reviewed', 'snapshots', SCENE_SNAPSHOT)
    const env = JSON.parse(readFileSync(p, 'utf8')) as Record<string, unknown>
    ;(env.snapshot as Record<string, unknown>).sceneId = 'scene_' + 'a'.repeat(32)
    writeFileSync(p, JSON.stringify(env))
    const report = validateReviewedSnapshots(pack)
    expect(report.issues.some((i) => i.level === 'error' && i.message.includes('deriveSceneId'))).toBe(true)
  })

  it('重复 sceneId 报错', () => {
    const pack = copyKalan()
    const src = join(pack, 'reviewed', 'snapshots', SCENE_SNAPSHOT)
    writeFileSync(join(pack, 'reviewed', 'snapshots', 'kalan-test-fixture-scene-border-town-0.1.1.json'), readFileSync(src))
    const report = validateReviewedSnapshots(pack)
    expect(report.issues.some((i) => i.level === 'error' && i.message.includes('重复 sceneId'))).toBe(true)
  })

  it('缺少 snapshot 对象报错', () => {
    const pack = copyKalan()
    const p = join(pack, 'reviewed', 'snapshots', SCENE_SNAPSHOT)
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

  it('validate pack 集成：kalan-test-fixture 通过（含 reviewed 信封检查）', () => {
    const pack = fixtureKalanPath()
    if (!existsSync(pack)) throw new Error(`找不到 kalan-test-fixture：${pack}`)
    const report = validatePack(pack)
    expect(report.issues.filter((i) => i.level === 'error')).toEqual([])
  })
})
