import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { registerCheckTool, TOOLS } from '../../src/tools.ts'
import { CHECK_TOOL_INPUT_SCHEMA } from '../../src/contracts.ts'

const srcDir = fileURLToPath(new URL('../../src', import.meta.url))

describe('插件契约', () => {
  it('工具 schema 声明 input 必填字段', () => {
    const schema = CHECK_TOOL_INPUT_SCHEMA as unknown as { required?: readonly string[] }
    expect(schema.required).toContain('ruleDataId')
    expect(schema.required).toContain('target')
  })

  it('工具定义与契约 schema 一致', () => {
    const tool = TOOLS.find((t) => t.name === 'rule_check')
    expect(tool).toBeDefined()
    expect(tool!.inputSchema).toEqual(CHECK_TOOL_INPUT_SCHEMA)
  })

  it('registerCheckTool 经假注册器注册全部工具', () => {
    const registered: string[] = []
    const names = registerCheckTool({ tool: (name) => registered.push(name) })
    expect(names).toEqual(['rule_check'])
    expect(registered).toEqual(['rule_check'])
  })

  it('src 不 import DSH 内部模块（只允许 Cordis seam 与 SDK seam）', () => {
    for (const file of ['index.ts', 'contracts.ts', 'rules.ts', 'tools.ts']) {
      const src = readFileSync(join(srcDir, file), 'utf8')
      for (const line of src.split('\n')) {
        const m = /(?:import|export)\s+[^"']*?from\s+["']([^"']+)["']/.exec(line)
        if (m && m[1].startsWith('@deepseek-ai/dsh-') && !m[1].startsWith('@deepseek-ai/dsh-agent-rp-')) {
          throw new Error(`${file} 导入了 DSH 内部模块：${m[1]}`)
        }
      }
    }
  })
})
