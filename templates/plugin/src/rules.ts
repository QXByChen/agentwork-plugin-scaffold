/**
 * 规则 guard/reducer：返回候选（含证据引用），不写 canonical。
 * 纯函数、无副作用；世界数据一律经入参（rule-data）传入，禁止硬编码。
 */
import type { RuleCheckCandidate, RuleCheckInput } from './contracts.ts'

/**
 * 通用规则 guard：对输入执行规则判定并返回候选。
 * 示例实现：目标对象 `allow` 为 true 时通过；接入真实规则时以
 * rule-data 的 constraints 为准。
 * @param input - 规则检查输入。
 * @returns 候选结果（evidenceRefs 非空）。
 */
export function checkRule(input: RuleCheckInput): RuleCheckCandidate {
  return {
    type: 'rule-check-result',
    passed: input.target.allow === true,
    ruleDataId: input.ruleDataId,
    evidenceRefs: [`input:${input.ruleDataId}`],
  }
}
