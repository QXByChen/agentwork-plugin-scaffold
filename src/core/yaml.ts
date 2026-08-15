import { readFileSync } from 'node:fs'
import { parse as yamlParse } from 'yaml'

export interface FrontMatter {
  /** front-matter 解析出的 YAML 数据 */
  data: unknown
  /** front-matter 之后的正文 */
  body: string
}

const FRONT_MATTER_RE = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)([\s\S]*)$/

/**
 * 拆分 Markdown front-matter。
 * 返回 null 表示缺少 front-matter；YAML 解析错误会原样抛出（由调用方报告）。
 */
export function splitFrontMatter(content: string): FrontMatter | null {
  const m = FRONT_MATTER_RE.exec(content)
  if (!m) return null
  return { data: yamlParse(m[1]), body: m[2] }
}

/** 读取文件并去掉可能的 BOM。 */
export function readUtf8(path: string): string {
  return readFileSync(path, 'utf8').replace(/^\uFEFF/, '')
}
