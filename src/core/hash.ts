/**
 * 内容寻址哈希：与 worldforge agent-rp core 的 computeStateHash / stableId
 * 算法保持一致（canonicalize 键排序 + sha256），供 compiled/reviewed 信封的
 * contentHash 与 sceneId 派生使用。scaffold 自包含实现，不依赖 worldforge。
 */
import { createHash } from 'node:crypto'

/**
 * 将 JSON 兼容值确定性地序列化为字符串：对象键排序、数组保序、
 * 仅有限数值、无环、仅普通对象。
 * @param value - 待序列化值。
 * @param ancestors - 当前路径上已出现的对象，用于环检测。
 * @returns 规范化字符串。
 */
function canonicalize(value: unknown, ancestors: ReadonlySet<object>): string {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') {
    return JSON.stringify(value)
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      throw new TypeError('哈希输入只能包含有限数值')
    }
    return JSON.stringify(value)
  }
  if (typeof value !== 'object') {
    throw new TypeError('哈希输入必须是 JSON 兼容值')
  }
  if (ancestors.has(value)) {
    throw new TypeError('哈希输入不能包含环')
  }
  const next = new Set(ancestors).add(value)
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalize(item, next)).join(',')}]`
  }
  const prototype = Object.getPrototypeOf(value) as object | null
  if (prototype !== Object.prototype && prototype !== null) {
    throw new TypeError('哈希输入只能包含普通对象')
  }
  const record = value as Record<string, unknown>
  return `{${Object.keys(record)
    .sort()
    .map((key) => `${JSON.stringify(key)}:${canonicalize(record[key], next)}`)
    .join(',')}}`
}

/**
 * 对 JSON 兼容值计算内容寻址哈希：`sha256:<64 hex>`。
 * @param state - 待哈希值。
 * @returns 内容哈希。
 */
export function computeStateHash(state: unknown): string {
  return `sha256:${createHash('sha256').update(canonicalize(state, new Set())).digest('hex')}`
}

/** contentHash 正则：sha256: + 64 位小写 hex。 */
export const CONTENT_HASH_RE = /^sha256:[a-f0-9]{64}$/

/**
 * 由组成部分派生稳定 id：`<prefix>_<前 32 位 hex>`。
 * 与 worldforge stableId 一致。
 * @param prefix - 稳定 id 前缀。
 * @param parts - 参与哈希的部分。
 * @returns 稳定 id。
 */
export function stableId(prefix: string, ...parts: readonly unknown[]): string {
  const hex = computeStateHash(parts).slice('sha256:'.length, 'sha256:'.length + 32)
  return `${prefix}_${hex}`
}

/**
 * 派生场景稳定 sceneId：`scene_` + 前 32 位 sha256 hex（对
 * ['scene', namespace, sceneVersion] 计算），与 worldforge
 * deriveSceneId(namespace, sceneVersion) 一致。
 * @param namespace - 内容包 namespace。
 * @param sceneVersion - 场景内容版本。
 * @returns 稳定 sceneId。
 */
export function deriveSceneId(namespace: string, sceneVersion: string): string {
  return stableId('scene', namespace, sceneVersion)
}
