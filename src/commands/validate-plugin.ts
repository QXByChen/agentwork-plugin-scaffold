import { resolve } from 'node:path'
import { hasErrors, validatePlugin } from '../validate/plugin.ts'
import type { PluginValidationReport } from '../validate/plugin.ts'

export interface ValidatePluginCliOptions {
  runTests?: boolean
  worldTerms?: readonly string[]
}

/** `node src/cli.ts validate plugin <path>` 命令实现。 */
export function validatePluginCommand(args: string[], options: ValidatePluginCliOptions = {}): number {
  const positional = args.filter((a) => !a.startsWith('-'))
  if (positional.length !== 1) {
    console.error('用法：node src/cli.ts validate plugin <path> [--run-tests] [--world-names a,b]')
    return 1
  }
  const report = validatePlugin(resolve(positional[0]), {
    runTests: options.runTests,
    worldTerms: options.worldTerms,
  })
  printReport(report)
  return hasErrors(report) ? 2 : 0
}

function printReport(report: PluginValidationReport): void {
  const { pluginDir, issues, sourceFileCount } = report
  const errors = issues.filter((i) => i.level === 'error')
  const warns = issues.filter((i) => i.level === 'warn')
  console.log(`插件仓库校验：${pluginDir}`)
  for (const issue of issues) {
    const icon = issue.level === 'error' ? '✖' : '⚠'
    const file = issue.file ? ` ${issue.file}` : ''
    console.log(`  ${icon} [${issue.scope}]${file}：${issue.message}`)
  }
  if (errors.length === 0 && warns.length === 0) {
    console.log('  ✔ 无错误、无警告')
  }
  const tail = `${sourceFileCount} 个代码文件${warns.length ? `，${warns.length} 条警告` : ''}`
  console.log(errors.length ? `校验结果：失败（${errors.length} 个错误，${tail}）` : `校验结果：通过（${tail}）`)
}
