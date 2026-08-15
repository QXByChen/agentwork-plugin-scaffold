/**
 * 模型面工具（可选）：定义 + 注册。
 * 工具只读入参与规则数据并返回候选；SDK 契约落地后改用 SDK 提供的
 * 工具注册函数，工具定义与处理器签名保持不变。
 */
import type { RuleCheckCandidate, RuleCheckInput } from './contracts.ts'
import { CHECK_TOOL_INPUT_SCHEMA } from './contracts.ts'
import { checkRule } from './rules.ts'

/** 工具定义（纯数据，便于契约测试）。 */
export interface ToolDefinition {
  name: string
  description: string
  inputSchema: Record<string, unknown>
}

/** 本插件声明的模型面工具。 */
export const TOOLS: readonly ToolDefinition[] = [
  {
    name: 'rule_check',
    description: '对规则检查输入执行规则判定，返回带证据引用的候选结果。',
    inputSchema: CHECK_TOOL_INPUT_SCHEMA,
  },
]

/**
 * 工具注册 seam：与 Cordis Context 兼容的最小接口（工具为可选能力）。
 * SDK 契约落地后，用 SDK 提供的注册函数替换这里的调用点。
 */
export interface ToolRegistrar {
  tool?: (name: string, schema: Record<string, unknown>, handler: (input: RuleCheckInput) => RuleCheckCandidate) => void
}

/** 工具处理器：把规则判定函数包成工具调用（纯函数）。 */
export function handleCheckTool(input: RuleCheckInput): RuleCheckCandidate {
  return checkRule(input)
}

/**
 * 注册本插件的模型面工具。
 * @param ctx - 工具注册 seam（Cordis 上下文或其子集；测试可传假注册器）。
 * @returns 实际注册的工具名列表。
 */
export function registerCheckTool(ctx: ToolRegistrar): string[] {
  const registered: string[] = []
  for (const def of TOOLS) {
    if (ctx.tool) {
      ctx.tool(def.name, def.inputSchema, handleCheckTool)
      registered.push(def.name)
    }
  }
  return registered
}
