import { describe, expect, it } from 'vitest'
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { validatePack } from '../src/validate/pack.ts'
import type { ValidationIssue } from '../src/validate/pack.ts'
import { copyTree, fixtureKalanPath, makeTempDir } from './helpers.ts'

function errorsOf(packDir: string): ValidationIssue[] {
  return validatePack(packDir).issues.filter((i) => i.level === 'error')
}

/** 拷贝一份 kalan fixture 到临时目录 */
function copyKalan(): string {
  const packDir = join(makeTempDir(), 'kalan-test-fixture')
  copyTree(fixtureKalanPath(), packDir)
  return packDir
}

function mutateFile(packDir: string, rel: string, fn: (content: string) => string): void {
  const p = join(packDir, rel)
  writeFileSync(p, fn(readFileSync(p, 'utf8')))
}

/** 取 source/rules 或 source/styles 下第一个 .yaml 文件（fixture 文件名会随内容创作变动） */
function firstDataYaml(packDir: string): string {
  for (const dir of ['rules', 'styles']) {
    const abs = join(packDir, 'source', dir)
    if (!existsSync(abs)) continue
    const file = readdirSync(abs).find((f) => f.endsWith('.yaml'))
    if (file) return `source/${dir}/${file}`
  }
  throw new Error('fixture 缺少 rules/styles 下的 .yaml 文件')
}

/** 取 source/<dir> 下第一个 .md 文件 */
function firstMarkdown(packDir: string, dir: string): string {
  const abs = join(packDir, 'source', dir)
  const file = readdirSync(abs).find((f) => f.endsWith('.md'))
  if (!file) throw new Error(`fixture 缺少 source/${dir} 下的 .md 文件`)
  return `source/${dir}/${file}`
}

describe('validate pack — kalan fixture 通过', () => {
  it('kalan 无错误', () => {
    const kalan = fixtureKalanPath()
    if (!existsSync(kalan)) {
      throw new Error(`找不到 kalan-test-fixture：${kalan}（可用环境变量 KALAN_PACK_PATH 指定）`)
    }
    const report = validatePack(kalan)
    expect(report.sourceFileCount).toBeGreaterThanOrEqual(5)
    expect(errorsOf(kalan).map((e) => `${e.scope} ${e.file ?? ''} ${e.message}`)).toEqual([])
  })
})

describe('validate pack — 故意错误必须失败', () => {
  it('缺少 front-matter', () => {
    const pack = copyKalan()
    mutateFile(pack, 'source/world/overview.md', (c) => c.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, ''))
    const errs = errorsOf(pack)
    expect(errs.some((e) => e.message.includes('front-matter'))).toBe(true)
  })

  it('错误 type（与目录不符）', () => {
    const pack = copyKalan()
    mutateFile(pack, 'source/world/overview.md', (c) => c.replace('type: world', 'type: scene'))
    const errs = errorsOf(pack)
    expect(errs.some((e) => e.message.includes('type') && e.message.includes('scene'))).toBe(true)
  })

  it('脚本片段（HTML script）', () => {
    const pack = copyKalan()
    mutateFile(pack, firstMarkdown(pack, 'scenes'), (c) => `${c}\n<script>alert(1)</script>\n`)
    const errs = errorsOf(pack)
    expect(errs.some((e) => e.scope === 'forbidden' && e.message.includes('script'))).toBe(true)
  })

  it('脚本片段（shebang）', () => {
    const pack = copyKalan()
    mutateFile(pack, 'source/world/overview.md', (c) => `${c}\n#!/bin/bash\necho hi\n`)
    const errs = errorsOf(pack)
    expect(errs.some((e) => e.scope === 'forbidden' && e.message.includes('脚本'))).toBe(true)
  })

  it('代码块', () => {
    const pack = copyKalan()
    mutateFile(pack, 'source/world/overview.md', (c) => `${c}\n\`\`\`bash\necho hi\n\`\`\`\n`)
    const errs = errorsOf(pack)
    expect(errs.some((e) => e.scope === 'forbidden' && e.message.includes('代码块'))).toBe(true)
  })

  it('Windows 绝对路径', () => {
    const pack = copyKalan()
    mutateFile(pack, 'source/world/overview.md', (c) => `${c}\n参考 C:\\Users\\x\\notes.txt\n`)
    const errs = errorsOf(pack)
    expect(errs.some((e) => e.scope === 'forbidden' && e.message.includes('绝对路径'))).toBe(true)
  })

  it('外部 include（!include）', () => {
    const pack = copyKalan()
    mutateFile(pack, firstDataYaml(pack), (c) => `${c}\n!include ../other.yaml\n`)
    const errs = errorsOf(pack)
    expect(errs.some((e) => e.scope === 'forbidden' && e.message.includes('include'))).toBe(true)
  })

  it('外部 URL', () => {
    const pack = copyKalan()
    mutateFile(pack, firstMarkdown(pack, 'scenes'), (c) => `${c}\n详见 https://example.com/docs\n`)
    const errs = errorsOf(pack)
    expect(errs.some((e) => e.scope === 'forbidden' && e.message.includes('外部 URL'))).toBe(true)
  })

  it('pack.yaml namespace 与目录名不一致', () => {
    const pack = copyKalan()
    mutateFile(pack, 'pack.yaml', (c) => c.replace('namespace: kalan-test-fixture', 'namespace: other'))
    const errs = errorsOf(pack)
    expect(errs.some((e) => e.message.includes('namespace') && e.message.includes('不一致'))).toBe(true)
  })

  it('重复 id', () => {
    const pack = copyKalan()
    const src = readFileSync(join(pack, 'source/characters/innkeeper.md'), 'utf8')
    writeFileSync(join(pack, 'source/characters/innkeeper-copy.md'), src)
    const errs = errorsOf(pack)
    expect(errs.some((e) => e.message.includes('重复 id'))).toBe(true)
  })

  it('文件名与 id 末段不一致', () => {
    const pack = copyKalan()
    renameSync(join(pack, 'source/scenes/border-town.md'), join(pack, 'source/scenes/other-town.md'))
    const errs = errorsOf(pack)
    expect(errs.some((e) => e.message.includes('文件名') && e.message.includes('不一致'))).toBe(true)
  })

  it('refs 不允许路径', () => {
    const pack = copyKalan()
    // 在 front-matter 结束符前插入 refs，避免依赖具体文件内容
    mutateFile(pack, 'source/world/overview.md', (c) =>
      c.replace(/\n---\r?\n/, '\nrefs: ["../other.md"]\n---\n'),
    )
    const errs = errorsOf(pack)
    expect(errs.some((e) => e.scope === 'refs')).toBe(true)
  })

  it('source/ 下不允许未知目录', () => {
    const pack = copyKalan()
    mkdirSync(join(pack, 'source', 'hacks'))
    const errs = errorsOf(pack)
    expect(errs.some((e) => e.message.includes('未知目录'))).toBe(true)
  })
})