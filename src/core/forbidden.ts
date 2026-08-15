/**
 * 正文/纯 YAML 禁止内容扫描：
 * content-format.md 3.1 —— 禁止可执行脚本、代码块、绝对路径、外部 include/链接。
 */

export interface ForbiddenPattern {
  id: string
  label: string
  re: RegExp
}

export const FORBIDDEN_PATTERNS: readonly ForbiddenPattern[] = [
  { id: 'shebang', label: '可执行脚本（shebang）', re: /^#!\s*\S+/m },
  { id: 'script-tag', label: 'HTML script 标签', re: /<\/?script\b/i },
  { id: 'javascript-url', label: 'javascript: URL', re: /javascript\s*:/i },
  {
    id: 'event-handler',
    label: 'HTML 事件处理器',
    re: /\b(?:on(?:click|load|error|change|submit|mouseover|mouseout|focus|blur|input|keydown|keyup))\s*=/i,
  },
  { id: 'code-fence', label: 'Markdown 代码块', re: /^(?:```|~~~)/m },
  { id: 'import-statement', label: 'import 语句', re: /\bimport\s+[^;\n]{1,200}?\s+from\s+["']/ },
  { id: 'require-call', label: 'require() 调用', re: /\brequire\s*\(/ },
  { id: 'win-abs-path', label: 'Windows 绝对路径', re: /[A-Za-z]:[\\/]/ },
  {
    id: 'unix-abs-path',
    label: '绝对路径（/…）',
    // 裸路径形式要求前一个字符不是单词字符/点/斜杠/连字符，避免把 id（kalan/world/overview）误判
    re: /(?:\[[^\]]*\]\(|\bsrc\s*=\s*["']|\bhref\s*=\s*["'])\/|(?<![A-Za-z0-9_./-])\/[A-Za-z0-9_.-]+(?:\/[A-Za-z0-9_.-]+)+/,
  },
  { id: 'external-url', label: '外部 URL', re: /https?:\/\/[^\s"'<>)]+/i },
  {
    id: 'include-directive',
    label: '外部 include 指令',
    re: /(?:^|\s)(?:!include|#include|\{%\s*include|\{\{\s*include\b)|^\s*include\s*:/mi,
  },
]

export interface ForbiddenHit {
  pattern: ForbiddenPattern
  /** 命中的原文片段 */
  match: string
}

export interface ScanOptions {
  /** 允许 Markdown 代码块（用于 README 等包级说明文档，非 source 内容文档） */
  codeFenceAllowed?: boolean
}

/** 扫描文本，返回命中的禁止模式（每种模式最多报告一次）。 */
export function scanForbidden(content: string, options: ScanOptions = {}): ForbiddenHit[] {
  const hits: ForbiddenHit[] = []
  for (const pattern of FORBIDDEN_PATTERNS) {
    if (options.codeFenceAllowed && pattern.id === 'code-fence') continue
    const m = content.match(pattern.re)
    if (m) hits.push({ pattern, match: m[0] })
  }
  return hits
}
