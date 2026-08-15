import { describe, expect, it } from 'vitest'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { generatePack, parsePackArgs } from '../src/commands/pack.ts'
import { validatePack } from '../src/validate/pack.ts'
import { NAMESPACE_RE } from '../src/core/constants.ts'
import { makeTempDir } from './helpers.ts'

describe('pack 命令参数解析', () => {
  it('解析 namespace / --target / --force', () => {
    expect(parsePackArgs(['kalan', '--target', 'x', '--force'])).toEqual({
      namespace: 'kalan',
      target: 'x',
      force: true,
    })
    expect(parsePackArgs(['kalan'])).toEqual({ namespace: 'kalan', force: false })
  })

  it('缺参数 / 多参数 / 未知选项报错', () => {
    expect('error' in parsePackArgs([])).toBe(true)
    expect('error' in parsePackArgs(['a', 'b'])).toBe(true)
    expect('error' in parsePackArgs(['--unknown'])).toBe(true)
    expect('error' in parsePackArgs(['kalan', '--target'])).toBe(true)
  })

  it('namespace 命名规则', () => {
    expect(NAMESPACE_RE.test('kalan')).toBe(true)
    expect(NAMESPACE_RE.test('kalan-2')).toBe(true)
    expect(NAMESPACE_RE.test('a')).toBe(false)
    expect(NAMESPACE_RE.test('Kalan')).toBe(false)
    expect(NAMESPACE_RE.test('bad_name')).toBe(false)
    expect(NAMESPACE_RE.test('kalan_extra')).toBe(false)
    expect('error' in parsePackArgs(['bad_name'])).toBe(true)
  })
})

describe('pack 命令生成', () => {
  it('生成四层结构骨架', () => {
    const base = makeTempDir()
    const packDir = join(base, 'packs', 'kalan')
    generatePack(packDir, 'kalan')
    for (const sub of ['pack.yaml', 'source', 'compiled', 'reviewed', 'candidates']) {
      expect(existsSync(join(packDir, sub)), `缺少 ${sub}`).toBe(true)
    }
    for (const f of [
      'source/world/overview.md',
      'source/scenes/example-scene.md',
      'source/characters/example-npc.md',
      'source/rules/example-rules.yaml',
      'source/styles/default-prose.yaml',
      'reviewed/README.md',
      'candidates/README.md',
    ]) {
      expect(existsSync(join(packDir, f)), `缺少 ${f}`).toBe(true)
    }
    const packYaml = readFileSync(join(packDir, 'pack.yaml'), 'utf8')
    expect(packYaml).toContain('namespace: kalan')
    const overview = readFileSync(join(packDir, 'source/world/overview.md'), 'utf8')
    expect(overview).toContain('id: kalan/world/overview')
    expect(overview).not.toContain('{{')
  })

  it('生成结果通过 validate pack', () => {
    const base = makeTempDir()
    const packDir = join(base, 'packs', 'kalan')
    generatePack(packDir, 'kalan')
    const report = validatePack(packDir)
    const errors = report.issues.filter((i) => i.level === 'error')
    expect(errors.map((e) => `${e.scope} ${e.file ?? ''} ${e.message}`)).toEqual([])
  })
})
