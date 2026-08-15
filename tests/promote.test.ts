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
