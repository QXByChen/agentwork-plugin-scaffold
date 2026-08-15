/** content-format.md / scaffold-design.md 定义的常量与映射。 */

/** namespace 命名规则：[a-z][a-z0-9-]{1,31} */
export const NAMESPACE_RE = /^[a-z][a-z0-9-]{1,31}$/

/** id 形如 <namespace>/<type>/<name>（三段，kebab-case） */
export const ID_RE = /^[a-z][a-z0-9-]*\/[a-z][a-z0-9-]*\/[a-z0-9-]+$/

/** source/ 顶层目录 → 文档 type */
export const DIR_TO_TYPE: Readonly<Record<string, string>> = {
  world: 'world',
  regions: 'region',
  factions: 'faction',
  scenes: 'scene',
  characters: 'character',
  rules: 'rule-data',
  styles: 'style-profile',
}

export const SOURCE_DIRS: readonly string[] = Object.keys(DIR_TO_TYPE)

/** 可校验的 source 文档 type（也是 schema 名） */
export const SOURCE_TYPES = [
  'world',
  'region',
  'faction',
  'scene',
  'character',
  'rule-data',
  'style-profile',
] as const

export type SourceType = (typeof SOURCE_TYPES)[number]

/** pack 根目录允许的条目 */
export const PACK_TOP_LEVEL: readonly string[] = ['pack.yaml', 'source', 'compiled', 'reviewed', 'candidates']

/** 插件仓库目录/包名规则：agentwork-plugin-<kebab-name> */
export const PLUGIN_NAME_RE = /^agentwork-plugin-[a-z][a-z0-9-]*$/

/** 插件名规则（<name> 部分） */
export const PLUGIN_SHORT_NAME_RE = /^[a-z][a-z0-9-]{1,31}$/

/** 允许的插件 import 前缀：SDK seam（agent-rp 系列）与 Cordis seam */
export const PLUGIN_SDK_IMPORT_PREFIXES: readonly string[] = ['@deepseek-ai/dsh-agent-rp-']

/** DSH 内部包前缀（非 SDK seam 一律禁止 import） */
export const DSH_INTERNAL_IMPORT_PREFIX = '@deepseek-ai/dsh-'

/** 默认世界专名黑名单（基础硬编码检查，可用 --world-names / PLUGIN_WORLD_NAMES 覆盖） */
export const DEFAULT_WORLD_TERMS: readonly string[] = ['kalan']

/** canonical writer 标识（启发式，命中即报错） */
export const CANONICAL_WRITER_PATTERNS: readonly { label: string; re: RegExp }[] = [
  { label: 'canonical writer 注册', re: /register\w*Canonical\w*/ },
  { label: 'canonical writer 标识', re: /\bcanonicalWriter\b|\bcanonical-writer\b/ },
  { label: 'canonical 写入调用', re: /\bwriteCanonical\w*\(|\bcommitCanonical\w*\(/ },
]
