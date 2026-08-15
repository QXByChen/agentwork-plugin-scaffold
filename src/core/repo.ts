import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'

/** 仓库根目录（本文件位于 src/core/，向上两级） */
export const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')

/** 内置 JSON Schema 目录 */
export const schemasDir = resolve(repoRoot, 'schemas')

/** pack 骨架模板目录 */
export const packTemplatesDir = resolve(repoRoot, 'templates', 'pack')

/** plugin 仓库模板目录 */
export const pluginTemplatesDir = resolve(repoRoot, 'templates', 'plugin')
