import { describe, expect, it } from 'vitest'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { parseCandidatesArgs, candidatesCommand } from '../src/commands/candidates.ts'
import { validatePack } from '../src/validate/pack.ts'
import { copyTree, fixtureKalanPath, makeTempDir } from './helpers.ts'

function copyKalan(): string {
  const packDir = join(makeTempDir(), 'kalan-test-fixture')
  copyTree(fixtureKalanPath(), packDir)
  return packDir
}

function addCandidate(packDir: string, name: string, content: string): string {
  const dir = join(packDir, 'candidates', '2026-08-16')
  mkdirSync(dir, { recursive: true })
  const file = join(dir, name)
  writeFileSync(file, content, 'utf8')
  return file
}

const GOOD_CANDIDATE = `---
id: kalan-test-fixture/character/tavern-hand
type: character
schemaVersion: 1
status: draft
tags: [kalan, npc]
provenance:
  sourceVersion: "0.1.0"
  exclusions:
    - 'NSFW 与性相关内容：全部排除'
updated: 2026-08-16
actorRef: kalan-test-fixture/character/tavern-hand
tier: minor
templateRef: kalan-test-fixture/template/tavern-hand
scene: kalan-test-fixture/scene/border-town
knowledge: { known: [kalan-test-fixture/fact/border-town-layout], unknown: [] }
relationships: {}
state: { disposition: 勤快 }
evidence:
  - eventId: rp/domain-commit:abc
---
# 旅店帮工（候选草稿）

待审阅的新 NPC 草稿。
`

describe('candidates 参数解析', () => {
  it('list', () => {
    expect(parseCandidatesArgs(['list', 'x'])).toEqual({ action: 'list', packPath: 'x' })
    expect('error' in parseCandidatesArgs(['list'])).toBe(true)
    expect('error' in parseCandidatesArgs(['bogus', 'x'])).toBe(true)
  })

  it('adopt', () => {
    expect(parseCandidatesArgs(['adopt', 'x', 'c.md', '--target', 'source/a.md'])).toEqual({
      action: 'adopt',
      packPath: 'x',
      candidateFile: 'c.md',
      target: 'source/a.md',
    })
    expect('error' in parseCandidatesArgs(['adopt', 'x', 'c.md'])).toBe(true)
    expect('error' in parseCandidatesArgs(['adopt', 'x', 'c.md', '--target'])).toBe(true)
  })
})

describe('candidates adopt', () => {
  it('成功：写入 source、整包复验、候选归档', () => {
    const pack = copyKalan()
    const file = addCandidate(pack, 'tavern-hand.md', GOOD_CANDIDATE)
    const code = candidatesCommand(['adopt', pack, file, '--target', 'source/characters/tavern-hand.md'])
    expect(code).toBe(0)
    expect(existsSync(join(pack, 'source', 'characters', 'tavern-hand.md'))).toBe(true)
    // 候选已归档（adopted/<today>/）
    const adopted = join(pack, 'candidates', 'adopted')
    expect(existsSync(adopted)).toBe(true)
    expect(existsSync(join(pack, 'candidates', '2026-08-16', 'tavern-hand.md'))).toBe(false)
    // 整包仍通过校验
    const report = validatePack(pack, { checkReviewed: false })
    expect(report.issues.filter((i) => i.level === 'error')).toEqual([])
  })

  it('无 evidence 引用拒绝（fail closed）', () => {
    const pack = copyKalan()
    const file = addCandidate(pack, 'no-evidence.md', '# 没有证据的候选\n')
    const code = candidatesCommand(['adopt', pack, file, '--target', 'source/characters/x.md'])
    expect(code).toBe(1)
    expect(existsSync(join(pack, 'source', 'characters', 'x.md'))).toBe(false)
    expect(existsSync(file)).toBe(true)
  })

  it('候选不在 candidates/ 下拒绝', () => {
    const pack = copyKalan()
    const outside = join(makeTempDir(), 'elsewhere.md')
    writeFileSync(outside, GOOD_CANDIDATE)
    const code = candidatesCommand(['adopt', pack, outside, '--target', 'source/characters/x.md'])
    expect(code).toBe(1)
  })

  it('--target 逃逸 source/ 拒绝', () => {
    const pack = copyKalan()
    const file = addCandidate(pack, 'c.md', GOOD_CANDIDATE)
    const code = candidatesCommand(['adopt', pack, file, '--target', '../evil.md'])
    expect(code).toBe(1)
    expect(existsSync(join(pack, '..', 'evil.md'))).toBe(false)
  })

  it('adopt 后整包校验失败则回滚', () => {
    const pack = copyKalan()
    // 目标文档已存在；候选内容无 front-matter → 写入后校验失败 → 回滚
    const file = addCandidate(pack, 'broken.yaml', 'evidence: [x]\n')
    const target = join(pack, 'source', 'world', 'overview.md')
    const original = readFileSync(target, 'utf8')
    const code = candidatesCommand(['adopt', pack, file, '--target', 'source/world/overview.md'])
    expect(code).toBe(2)
    expect(readFileSync(target, 'utf8')).toBe(original)
    expect(existsSync(file)).toBe(true)
  })
})

describe('candidates list', () => {
  it('列出候选与 evidence 摘要', () => {
    const pack = copyKalan()
    addCandidate(pack, 'c1.md', GOOD_CANDIDATE)
    addCandidate(pack, 'c2.md', '# 无 evidence\n')
    const code = candidatesCommand(['list', pack])
    expect(code).toBe(0)
  })
})