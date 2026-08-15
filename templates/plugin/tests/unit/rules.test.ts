import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { checkRule } from '../../src/rules.ts'
import type { RuleCheckInput } from '../../src/contracts.ts'

const fixturesDir = fileURLToPath(new URL('../fixtures', import.meta.url))

describe('checkRule（规则 guard）', () => {
  it('返回带证据引用的候选', () => {
    const candidate = checkRule({ ruleDataId: 'demo/rule/check', target: { allow: true } })
    expect(candidate.type).toBe('rule-check-result')
    expect(candidate.passed).toBe(true)
    expect(candidate.evidenceRefs.length).toBeGreaterThan(0)
  })

  it('不通过时 passed 为 false', () => {
    const candidate = checkRule({ ruleDataId: 'demo/rule/check', target: { allow: false } })
    expect(candidate.passed).toBe(false)
  })

  it('规则数据来自入参（rule-data），代码不含世界内容', () => {
    const candidate = checkRule({ ruleDataId: 'any/rule/check', target: { allow: true } })
    expect(candidate.ruleDataId).toBe('any/rule/check')
  })

  it('读取 fixtures 输入执行判定', () => {
    const input = JSON.parse(readFileSync(join(fixturesDir, 'payload.json'), 'utf8')) as RuleCheckInput
    expect(checkRule(input).passed).toBe(true)
  })
})
