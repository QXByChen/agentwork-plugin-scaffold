import { describe, expect, it } from 'vitest'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { existsSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { copyTree, fixtureKalanPath, makeTempDir, repoRoot } from './helpers.ts'

const execFileAsync = promisify(execFile)
const cliEntry = join(repoRoot, 'src', 'cli.ts')

interface CliResult {
  code: number
  stdout: string
  stderr: string
}

/** 以真实进程运行 `node src/cli.ts ...`，验证验收要求的命令形态。 */
async function runCli(cwd: string, args: string[]): Promise<CliResult> {
  try {
    const { stdout, stderr } = await execFileAsync(process.execPath, [cliEntry, ...args], { cwd })
    return { code: 0, stdout, stderr }
  } catch (err) {
    const e = err as NodeJS.ErrnoException & { stdout?: string; stderr?: string }
    return { code: typeof e.code === 'number' ? e.code : 1, stdout: e.stdout ?? '', stderr: e.stderr ?? '' }
  }
}

describe('CLI 冒烟（node src/cli.ts）', () => {
  it('pack 命令在目标路径生成骨架', async () => {
    const base = makeTempDir()
    const res = await runCli(base, ['pack', 'smoke'])
    expect(res.code).toBe(0)
    expect(existsSync(join(base, 'packs', 'smoke', 'pack.yaml'))).toBe(true)
    expect(existsSync(join(base, 'packs', 'smoke', 'source', 'world', 'overview.md'))).toBe(true)
    expect(existsSync(join(base, 'packs', 'smoke', 'compiled'))).toBe(true)
  })

  it('pack --target 指定基目录', async () => {
    const base = makeTempDir()
    const target = join(base, 'out')
    const res = await runCli(base, ['pack', 'smoke2', '--target', target])
    expect(res.code).toBe(0)
    expect(existsSync(join(target, 'packs', 'smoke2', 'pack.yaml'))).toBe(true)
  })

  it('pack 已存在目录默认拒绝，--force 覆盖', async () => {
    const base = makeTempDir()
    await runCli(base, ['pack', 'smoke'])
    const again = await runCli(base, ['pack', 'smoke'])
    expect(again.code).toBe(1)
    expect(again.stderr).toContain('已存在')
    const forced = await runCli(base, ['pack', 'smoke', '--force'])
    expect(forced.code).toBe(0)
  })

  it('validate pack 对 kalan 通过（exit 0）', async () => {
    const kalan = fixtureKalanPath()
    if (!existsSync(kalan)) throw new Error(`找不到 kalan-test-fixture：${kalan}`)
    const res = await runCli(repoRoot, ['validate', 'pack', kalan])
    expect(res.code).toBe(0)
    expect(res.stdout).toContain('校验结果：通过')
  })

  it('validate pack 对错误内容包失败（exit 2）', async () => {
    const packDir = join(makeTempDir(), 'broken')
    mkdirSync(join(packDir, 'source', 'world'), { recursive: true })
    writeFileSync(
      join(packDir, 'pack.yaml'),
      [
        'namespace: broken',
        'schemaVersion: 1',
        'name: x',
        'description: x',
        'reviewStatus: draft',
        'version: 0.1.0',
        'dependencies: { plugins: [], contentPacks: [] }',
        'provenance: { sourceVersion: "0.1.0", exclusions: [] }',
        '',
      ].join('\n'),
    )
    writeFileSync(join(packDir, 'source/world/overview.md'), '# 没有 front-matter\n')
    const res = await runCli(repoRoot, ['validate', 'pack', packDir])
    expect(res.code).toBe(2)
    expect(res.stdout).toContain('front-matter')
    expect(res.stdout).toContain('校验结果：失败')
  })

  it('非法 namespace 失败（exit 1）', async () => {
    const res = await runCli(makeTempDir(), ['pack', 'Bad_Name'])
    expect(res.code).toBe(1)
  })

  it('--help 输出用法', async () => {
    const res = await runCli(repoRoot, ['--help'])
    expect(res.code).toBe(0)
    expect(res.stdout).toContain('pack <namespace>')
    expect(res.stdout).toContain('validate pack <path>')
    expect(res.stdout).toContain('plugin <name>')
    expect(res.stdout).toContain('validate plugin <path>')
    expect(res.stdout).toContain('compile <path>')
    expect(res.stdout).toContain('promote <path>')
    expect(res.stdout).toContain('validate reviewed <path>')
    expect(res.stdout).toContain('candidates')
  })
})

/** 拷贝一份 kalan fixture 到临时目录（CLI 冒烟用）。 */
function copyKalan(): string {
  const packDir = join(makeTempDir(), 'kalan-test-fixture')
  copyTree(fixtureKalanPath(), packDir)
  return packDir
}

describe('CLI 冒烟（M4 新命令）', () => {
  it('plugin 命令生成仓库骨架', async () => {
    const base = makeTempDir()
    const res = await runCli(base, ['plugin', 'dice'])
    expect(res.code).toBe(0)
    const pluginDir = join(base, 'agentwork-plugin-dice')
    expect(existsSync(join(pluginDir, 'package.json'))).toBe(true)
    expect(existsSync(join(pluginDir, 'src', 'index.ts'))).toBe(true)
    expect(existsSync(join(pluginDir, 'tests', 'unit', 'rules.test.ts'))).toBe(true)
  })

  it('plugin 已存在目录默认拒绝，--force 覆盖', async () => {
    const base = makeTempDir()
    await runCli(base, ['plugin', 'dice'])
    const again = await runCli(base, ['plugin', 'dice'])
    expect(again.code).toBe(1)
    expect(again.stderr).toContain('已存在')
    const forced = await runCli(base, ['plugin', 'dice', '--force'])
    expect(forced.code).toBe(0)
  })

  it('validate plugin 对生成模板通过（exit 0）', async () => {
    const base = makeTempDir()
    await runCli(base, ['plugin', 'dice'])
    const res = await runCli(repoRoot, ['validate', 'plugin', join(base, 'agentwork-plugin-dice')])
    expect(res.code).toBe(0)
    expect(res.stdout).toContain('校验结果：通过')
  })

  it('validate plugin 世界专名失败（exit 2）', async () => {
    const base = makeTempDir()
    await runCli(base, ['plugin', 'dice'])
    const pluginDir = join(base, 'agentwork-plugin-dice')
    writeFileSync(join(pluginDir, 'src', 'rules.ts'), readFileSync(join(pluginDir, 'src', 'rules.ts'), 'utf8') + "\n// const world = 'kalan'\n")
    const res = await runCli(repoRoot, ['validate', 'plugin', pluginDir])
    expect(res.code).toBe(2)
    expect(res.stdout).toContain('kalan')
  })

  it('compile / promote / validate reviewed 对 kalan 通过', async () => {
    const pack = copyKalan()
    const compiled = await runCli(repoRoot, ['compile', pack])
    expect(compiled.code).toBe(0)
    expect(compiled.stdout).toContain('编译结果：成功')
    expect(existsSync(join(pack, 'compiled', 'scenes', 'border-town.json'))).toBe(true)

    // 已存在审定快照 → 默认拒绝；--force 成功
    const refused = await runCli(repoRoot, ['promote', pack])
    expect(refused.code).toBe(2)
    expect(refused.stdout).toContain('已存在')
    const forced = await runCli(repoRoot, ['promote', pack, '--force'])
    expect(forced.code).toBe(0)
    expect(forced.stdout).toContain('已生成审定快照')

    const reviewed = await runCli(repoRoot, ['validate', 'reviewed', pack])
    expect(reviewed.code).toBe(0)
    expect(reviewed.stdout).toContain('校验结果：通过')
  })

  it('candidates adopt 对 kalan 通过', async () => {
    const pack = copyKalan()
    const candDir = join(pack, 'candidates', '2026-08-16')
    mkdirSync(candDir, { recursive: true })
    const cand = join(candDir, 'tavern-hand.md')
    writeFileSync(
      cand,
      [
        '---',
        'id: kalan-test-fixture/character/tavern-hand',
        'type: character',
        'schemaVersion: 1',
        'status: draft',
        'tags: [kalan, npc]',
        'provenance: { sourceVersion: "0.1.0", exclusions: [] }',
        'updated: 2026-08-16',
        'actorRef: kalan-test-fixture/character/tavern-hand',
        'tier: minor',
        'templateRef: kalan-test-fixture/template/tavern-hand',
        'scene: kalan-test-fixture/scene/border-town',
        'knowledge: { known: [], unknown: [] }',
        'relationships: {}',
        'state: {}',
        'evidence: [eventId: "rp/domain-commit:abc"]',
        '---',
        '# 旅店帮工',
        '',
        '待审阅草稿。',
        '',
      ].join('\n'),
    )
    const res = await runCli(repoRoot, ['candidates', 'adopt', pack, cand, '--target', 'source/characters/tavern-hand.md'])
    expect(res.code).toBe(0)
    expect(res.stdout).toContain('已 adopt')
    expect(existsSync(join(pack, 'source', 'characters', 'tavern-hand.md'))).toBe(true)
  })
})