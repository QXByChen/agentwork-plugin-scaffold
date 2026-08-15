/**
 * 本插件事件类型与 payload schema。
 * 纯类型与纯数据，零运行时依赖；SDK 契约落地后与 SDK 的规则契约类型对齐。
 */

/** 规则检查输入：内容无关的通用规则判定请求。 */
export interface RuleCheckInput {
  /** 规则数据 id（来自内容包 rule-data 文档，如 <namespace>/rule/<name>）。 */
  ruleDataId: string
  /** 被检查对象（字段值来自 rule-data 声明的数据）。 */
  target: Record<string, unknown>
}

/** 规则检查输出：候选结果，必须携带证据引用。 */
export interface RuleCheckCandidate {
  /** 候选事件类型（由本插件声明）。 */
  type: 'rule-check-result'
  /** 判定结果。 */
  passed: boolean
  /** 规则数据 id。 */
  ruleDataId: string
  /** 证据引用：触发判定的输入/事件/快照引用，无证据不判定。 */
  evidenceRefs: readonly string[]
}

/** 工具输入 schema（与 RuleCheckInput 对应）。 */
export const CHECK_TOOL_INPUT_SCHEMA = {
  type: 'object',
  properties: {
    ruleDataId: { type: 'string', description: '规则数据 id' },
    target: { type: 'object', description: '被检查对象' },
  },
  required: ['ruleDataId', 'target'],
} as const
