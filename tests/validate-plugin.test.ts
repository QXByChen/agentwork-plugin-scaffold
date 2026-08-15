import { describe, expect, it } from 'vitest'
import { readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { generatePlugin } from '../src/commands/plugin.ts'
import { scanImports, validatePlugin } from '../src/validate/plugin.ts'
import type { PluginValidationIssue } from '../src/validate/plugin.ts'
import { makeTempDir } from './helpers.ts'

function makePlugin(name = 'dice'): string {
  const base = makeTempDir()
  const pluginDir = join(base, `agentwork-plugin-${name}`)
  generatePlugin(pluginDir, name)
  return pluginDir
}

function errorsOf(pluginDir: string, options?: Parameters<typeof validatePlugin>[1]): PluginValidationIssue[] {
  return validatePlugin(pluginDir, options).issues.filter((i) => i.level === 'error')
}

function mutate(pluginDir: string, rel: string, fn: (content: string) => string): void {
  const p = join(pluginDir, rel)
  writeFileSync(p, fn(readFileSync(p, 'utf8')))
}

describe('validate plugin — 生成模板通过', () => {
  it('自校验无错误', () => {
    expect(errorsOf(makePlugin()).map((e) => `${e.scope} ${e.file ?? ''} ${e.message}`)).toEqual([])
  })
})

describe('validate plugin — 故意错误必须失败', () => {
  it('目录名不符合 agentwork-plugin-*', () => {
    const dir = makePlugin()
    const renamed = join(dir, '..', 'not-a-plugin')
    renameSync(dir, renamed)
    const errs = validatePlugin(renamed).issues.filter((i) => i.level === 'error')
    expect(errs.some((e) => e.message.includes('agentwork-plugin-*'))).toBe(true)
  })

  it('package.json name 不符合 / type 错误 / 缺 scripts.test', () => {
    let dir = makePlugin()
    mutate(dir, 'package.json', (c) => c.replace('"agentwork-plugin-dice"', '"some-other-name"'))
    expect(errorsOf(dir).some((e) => e.scope === 'package.json' && e.message.includes('agentwork-plugin-*'))).toBe(true)

    dir = makePlugin()
    mutate(dir, 'package.json', (c) => c.replace('"type": "module"', '"type": "commonjs"'))
    expect(errorsOf(dir).some((e) => e.scope === 'package.json' && e.message.includes('type 必须为 module'))).toBe(true)

    dir = makePlugin()
    mutate(dir, 'package.json', (c) => c.replace('"test": "vitest run"', '"test": ""'))
    expect(errorsOf(dir).some((e) => e.scope === 'package.json' && e.message.includes('scripts.test'))).toBe(true)
  })

  it('cordis.yml 缺失 / 组未声明 realm / 不引用包名', () => {
    let dir = makePlugin()
    rmSync(join(dir, 'cordis.yml'))
    expect(errorsOf(dir).some((e) => e.scope === 'cordis.yml' && e.message.includes('缺少'))).toBe(true)

    dir = makePlugin()
    mutate(dir, 'cordis.yml', (c) => c.replace('  isolate:\n    rpRuntime: true\n', ''))
    expect(errorsOf(dir).some((e) => e.scope === 'cordis.yml' && e.message.includes('realm'))).toBe(true)

    dir = makePlugin()
    mutate(dir, 'cordis.yml', (c) => c.replaceAll('agentwork-plugin-dice', 'agentwork-plugin-other'))
    expect(errorsOf(dir).some((e) => e.scope === 'cordis.yml' && e.message.includes('未引用包名'))).toBe(true)
  })

  it('tsconfig.json 缺失', () => {
    const dir = makePlugin()
    rmSync(join(dir, 'tsconfig.json'))
    expect(errorsOf(dir).some((e) => e.scope === 'tsconfig' && e.message.includes('缺少'))).toBe(true)
  })

  it('vitest.config.ts 缺失', () => {
    const dir = makePlugin()
    rmSync(join(dir, 'vitest.config.ts'))
    expect(errorsOf(dir).some((e) => e.scope === 'tests' && e.message.includes('vitest.config'))).toBe(true)
  })

  it('import DSH 内部模块（非 SDK seam）', () => {
    const dir = makePlugin()
    mutate(dir, 'src/rules.ts', (c) => `${c}\nimport { x } from '@deepseek-ai/dsh-agent-loop'\n`)
    const errs = errorsOf(dir)
    expect(errs.some((e) => e.scope === 'imports' && e.message.includes('dsh-agent-loop'))).toBe(true)
  })

  it('SDK seam import 允许（@deepseek-ai/dsh-agent-rp-*）', () => {
    const dir = makePlugin()
    mutate(dir, 'src/rules.ts', (c) => `${c}\nimport type { RuleGuard } from '@deepseek-ai/dsh-agent-rp-core'\n`)
    expect(errorsOf(dir).some((e) => e.scope === 'imports')).toBe(false)
  })

  it('世界专名硬编码（默认 kalan）', () => {
    const dir = makePlugin()
    mutate(dir, 'src/rules.ts', (c) => `${c}\n// 禁止：const world = 'kalan'\n`)
    expect(errorsOf(dir).some((e) => e.scope === 'content' && e.message.includes('kalan'))).toBe(true)
  })

  it('世界专名可配置（--world-names）', () => {
    const dir = makePlugin()
    mutate(dir, 'src/rules.ts', (c) => `${c}\n// 自定义世界名 foo\n`)
    expect(errorsOf(dir, { worldTerms: ['foo'] }).some((e) => e.scope === 'content' && e.message.includes('foo'))).toBe(true)
    // 未配置时不报
    expect(errorsOf(dir).some((e) => e.scope === 'content')).toBe(false)
  })

  it('canonical writer 标识', () => {
    const dir = makePlugin()
    mutate(dir, 'src/rules.ts', (c) => `${c}\nregisterCanonicalWriter()\n`)
    expect(errorsOf(dir).some((e) => e.scope === 'writer')).toBe(true)
  })

  it('README 双语缺失', () => {
    const dir = makePlugin()
    rmSync(join(dir, 'README.zh.md'))
    expect(errorsOf(dir).some((e) => e.scope === 'readme' && e.message.includes('README.zh'))).toBe(true)
  })

  it('tests/unit 下无测试', () => {
    const dir = makePlugin()
    rmSync(join(dir, 'tests', 'unit', 'rules.test.ts'))
    expect(errorsOf(dir).some((e) => e.scope === 'tests' && e.message.includes('unit'))).toBe(true)
  })
})

describe('scanImports', () => {
  it('识别 import / export-from / require 说明符', () => {
    const src = [
      "import type { Context } from '@deepseek-ai/cordis'",
      "import { x } from './local.ts'",
      "export * from '@deepseek-ai/dsh-agent-rp-core'",
      "const y = require('node:path')",
    ].join('\n')
    const specs = scanImports(src).map((h) => h.specifier)
    expect(specs).toEqual([
      '@deepseek-ai/cordis',
      './local.ts',
      '@deepseek-ai/dsh-agent-rp-core',
      'node:path',
    ])
  })
})
