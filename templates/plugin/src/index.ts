/**
 * agentwork-plugin-{{name}} 插件入口。
 *
 * 只使用 Cordis 插件 seam（apply(ctx)）；本插件只返回候选事件、reducer、
 * guard 与工具，不注册任何 canonical 写入面——canonical 状态只能由
 * GM 结算流程生效。
 */
import type { Context } from '@deepseek-ai/cordis'

/** 插件名（与 package.json 的 name 一致）。 */
export const name = 'agentwork-plugin-{{name}}'

/**
 * 插件激活入口：注册事件、reducer、guard 与工具。
 * @param ctx - Cordis 上下文（本插件只消费声明范围内的上下文与规则数据）。
 */
export function apply(ctx: Context): void {
  // 规则数据经内容包 rule-data 传入；世界内容一律来自数据，不在代码中内嵌。
  // SDK 契约落地后，在此用 SDK 提供的注册函数挂载事件/reducer/guard/工具，
  // 例如：registerCheckTool(ctx)（见 tools.ts，当前由契约测试用假注册器验证）。
  void ctx
}
