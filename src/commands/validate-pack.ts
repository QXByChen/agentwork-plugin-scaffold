import { resolve } from 'node:path'
import { hasErrors, validatePack } from '../validate/pack.ts'
import type { PackValidationReport } from '../validate/pack.ts'

/** `node src/cli.ts validate pack <path>` 命令实现。 */
export function validatePackCommand(args: string[]): number {
  if (args.length !== 1 || args[0].startsWith('-')) {
    console.error('用法：node src/cli.ts validate pack <path>')
    return 1
  }
  const report = validatePack(resolve(args[0]))
  printReport(report)
  return hasErrors(report) ? 2 : 0
}

function printReport(report: PackValidationReport): void {
  const { packDir, issues, sourceFileCount } = report
  const errors = issues.filter((i) => i.level === 'error')
  const warns = issues.filter((i) => i.level === 'warn')
  console.log(`内容包校验：${packDir}`)
  for (const issue of issues) {
    const icon = issue.level === 'error' ? '✖' : '⚠'
    const file = issue.file ? ` ${issue.file}` : ''
    console.log(`  ${icon} [${issue.scope}]${file}：${issue.message}`)
  }
  if (errors.length === 0 && warns.length === 0) {
    console.log('  ✔ 无错误、无警告')
  }
  const tail = `${sourceFileCount} 个 source 文件${warns.length ? `，${warns.length} 条警告` : ''}`
  console.log(errors.length ? `校验结果：失败（${errors.length} 个错误，${tail}）` : `校验结果：通过（${tail}）`)
}
