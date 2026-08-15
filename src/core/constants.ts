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
