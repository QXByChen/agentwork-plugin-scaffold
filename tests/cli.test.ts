import { describe, expect, it } from 'vitest'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fixtureKalanPath, makeTempDir, repoRoot } from './helpers.ts'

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
    if (!existsSync(kalan)) throw new Error(`找不到 kalan fixture：${kalan}`)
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
  })
})
