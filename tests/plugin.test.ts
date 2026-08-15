import { describe, expect, it } from 'vitest'
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { generatePlugin, parsePluginArgs } from '../src/commands/plugin.ts'
import { PLUGIN_NAME_RE, PLUGIN_SHORT_NAME_RE } from '../src/core/constants.ts'
import { validatePlugin } from '../src/validate/plugin.ts'
import { makeTempDir } from './helpers.ts'

function errorsOf(pluginDir: string): ReturnType<typeof validatePlugin>['issues'] {
  return validatePlugin(pluginDir).issues.filter((i) => i.level === 'error')
}

describe('plugin 命令参数解析', () => {
  it('解析 name / --target / --force', () => {
    expect(parsePluginArgs(['dice', '--target', 'x', '--force'])).toEqual({
      name: 'dice',
      target: 'x',
      force: true,
    })
    expect(parsePluginArgs(['dice'])).toEqual({ name: 'dice', force: false })
  })

  it('缺参数 / 多参数 / 未知选项报错', () => {
    expect('error' in parsePluginArgs([])).toBe(true)
    expect('error' in parsePluginArgs(['a', 'b'])).toBe(true)
    expect('error' in parsePluginArgs(['--unknown'])).toBe(true)
    expect('error' in parsePluginArgs(['dice', '--target'])).toBe(true)
  })

  it('拒绝带 agentwork-plugin- 前缀的插件名', () => {
    expect('error' in parsePluginArgs(['agentwork-plugin-dice'])).toBe(true)
  })

  it('插件名命名规则', () => {
    expect(PLUGIN_SHORT_NAME_RE.test('dice')).toBe(true)
    expect(PLUGIN_SHORT_NAME_RE.test('kalan-cardrules')).toBe(true)
    expect(PLUGIN_SHORT_NAME_RE.test('Dice')).toBe(false)
    expect(PLUGIN_SHORT_NAME_RE.test('bad_name')).toBe(false)
    expect(PLUGIN_NAME_RE.test('agentwork-plugin-dice')).toBe(true)
    expect(PLUGIN_NAME_RE.test('agentwork-plugin-2dice')).toBe(false)
    expect(PLUGIN_NAME_RE.test('agentwork-plugin-')).toBe(false)
    expect('error' in parsePluginArgs(['bad_name'])).toBe(true)
  })
})

describe('plugin 命令生成', () => {
  it('生成完整仓库模板', () => {
    const base = makeTempDir()
    const pluginDir = join(base, 'agentwork-plugin-dice')
    generatePlugin(pluginDir, 'dice')
    for (const f of [
      'package.json',
      'cordis.yml',
      'tsconfig.json',
      'vitest.config.ts',
      'README.md',
      'README.zh.md',
      'AGENTS.md',
      'src/index.ts',
      'src/contracts.ts',
      'src/rules.ts',
      'src/tools.ts',
      'tests/unit/rules.test.ts',
      'tests/contract/contract.test.ts',
      'tests/fixtures/rule-data.yaml',
      'tests/fixtures/payload.json',
    ]) {
      expect(existsSync(join(pluginDir, f)), `缺少 ${f}`).toBe(true)
    }
    const pkg = JSON.parse(readFileSync(join(pluginDir, 'package.json'), 'utf8')) as Record<string, unknown>
    expect(pkg.name).toBe('agentwork-plugin-dice')
    expect(pkg.type).toBe('module')
    const index = readFileSync(join(pluginDir, 'src/index.ts'), 'utf8')
    expect(index).toContain("name = 'agentwork-plugin-dice'")
    expect(index).not.toContain('{{')
    const cordis = readFileSync(join(pluginDir, 'cordis.yml'), 'utf8')
    expect(cordis).toContain('agentwork-plugin-dice')
    expect(cordis).not.toContain('{{')
  })

  it('生成结果通过 validate plugin（自校验）', () => {
    const base = makeTempDir()
    const pluginDir = join(base, 'agentwork-plugin-dice')
    generatePlugin(pluginDir, 'dice')
    expect(errorsOf(pluginDir).map((e) => `${e.scope} ${e.file ?? ''} ${e.message}`)).toEqual([])
  })

  it('生成结果不含未替换占位符', () => {
    const base = makeTempDir()
    const pluginDir = join(base, 'agentwork-plugin-dice')
    generatePlugin(pluginDir, 'dice')
    const check = (dir: string): void => {
      for (const entry of readdirSync(dir)) {
        const p = join(dir, entry)
        const st = statSync(p)
        if (st.isDirectory()) check(p)
        else {
          const content = readFileSync(p, 'utf8')
          expect(content, `残留占位符：${p}`).not.toMatch(/\{\{/)
        }
      }
    }
    check(pluginDir)
  })
})
