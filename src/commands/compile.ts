import { resolve } from 'node:path'
import { compilePack } from '../core/compile.ts'
import type { CompileReport } from '../core/compile.ts'

/** `node src/cli.ts compile <path>`：source → compiled 重建。 */
export function compileCommand(args: string[]): number {
  if (args.length !== 1 || args[0].startsWith('-')) {
    console.error('用法：node src/cli.ts compile <path>')
    return 1
  }
  const report = compilePack(resolve(args[0]))
  printReport(report)
  return report.issues.some((i) => i.level === 'error') ? 2 : 0
}

function printReport(report: CompileReport): void {
  const { packDir, issues, written, skipped } = report
  const errors = issues.filter((i) => i.level === 'error')
  console.log(`内容包编译：${packDir}`)
  for (const issue of issues) {
    const file = issue.file ? ` ${issue.file}` : ''
    const icon = issue.level === 'error' ? '✖' : '⚠'
    console.log(`  ${icon} [${issue.scope}]${file}：${issue.message}`)
  }
  for (const w of written) {
    console.log(`  ✔ compiled/${w}`)
  }
  for (const s of skipped) {
    console.log(`  － 跳过（无机器形态）：${s}`)
  }
  console.log(
    errors.length
      ? `编译结果：失败（${errors.length} 个错误，已写入 ${written.length} 个 compiled 文件）`
      : `编译结果：成功（已写入 ${written.length} 个 compiled 文件${skipped.length ? `，跳过 ${skipped.length} 个` : ''}）`,
  )
}
