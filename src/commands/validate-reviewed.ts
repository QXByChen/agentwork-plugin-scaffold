import { resolve } from 'node:path'
import { hasErrors, validateReviewedSnapshots } from '../validate/reviewed.ts'
import type { ReviewedValidationReport } from '../validate/reviewed.ts'

/** `node src/cli.ts validate reviewed <path>`：reviewed 快照信封与 provenance 校验。 */
export function validateReviewedCommand(args: string[]): number {
  if (args.length !== 1 || args[0].startsWith('-')) {
    console.error('用法：node src/cli.ts validate reviewed <path>')
    return 1
  }
  const report = validateReviewedSnapshots(resolve(args[0]))
  printReport(report)
  return hasErrors(report) ? 2 : 0
}

function printReport(report: ReviewedValidationReport): void {
  const { packDir, issues, envelopeCount } = report
  const errors = issues.filter((i) => i.level === 'error')
  const warns = issues.filter((i) => i.level === 'warn')
  console.log(`reviewed 快照校验：${packDir}`)
  for (const issue of issues) {
    const icon = issue.level === 'error' ? '✖' : '⚠'
    const file = issue.file ? ` ${issue.file}` : ''
    console.log(`  ${icon} [${issue.scope}]${file}：${issue.message}`)
  }
  if (errors.length === 0 && warns.length === 0) {
    console.log('  ✔ 无错误、无警告')
  }
  const tail = `${envelopeCount} 个信封${warns.length ? `，${warns.length} 条警告` : ''}`
  console.log(errors.length ? `校验结果：失败（${errors.length} 个错误，${tail}）` : `校验结果：通过（${tail}）`)
}
