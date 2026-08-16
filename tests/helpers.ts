import { cpSync, mkdirSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

/** scaffold 仓库根目录 */
export const repoRoot = resolve(fileURLToPath(new URL('.', import.meta.url)), '..')

/** 创建临时目录 */
export function makeTempDir(prefix = 'scaffold-test-'): string {
  return mkdtempSync(join(tmpdir(), prefix))
}

/** kalan-test-fixture 路径，可用环境变量 KALAN_PACK_PATH 覆盖 */
export function fixtureKalanPath(): string {
  return process.env.KALAN_PACK_PATH ?? resolve(repoRoot, '..', 'content', 'packs', 'kalan-test-fixture')
}

/** 递归拷贝目录 */
export function copyTree(src: string, dest: string): void {
  mkdirSync(dest, { recursive: true })
  cpSync(src, dest, { recursive: true })
}
