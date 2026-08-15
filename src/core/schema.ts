import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { Ajv } from 'ajv'
import { schemasDir } from './repo.ts'
import type { SourceType } from './constants.ts'

export interface SchemaIssue {
  /** JSON Pointer 路径（如 /rules/0/constraints/0/field） */
  path: string
  message: string
}

/** schema 文件名，按 pack.yaml / source 文档 type 索引 */
export const SCHEMA_FILE_BY_TYPE: Readonly<Record<string, string>> = {
  pack: 'pack.yaml.json',
  world: 'world.json',
  region: 'region.json',
  faction: 'faction.json',
  scene: 'scene.json',
  character: 'character.json',
  'rule-data': 'rule-data.json',
  'style-profile': 'style-profile.json',
}

export type SchemaType = 'pack' | SourceType

const SCHEMA_IDS: Readonly<Record<SchemaType, string>> = {
  pack: 'https://agentwork.local/schemas/pack.yaml.json',
  world: 'https://agentwork.local/schemas/world.json',
  region: 'https://agentwork.local/schemas/region.json',
  faction: 'https://agentwork.local/schemas/faction.json',
  scene: 'https://agentwork.local/schemas/scene.json',
  character: 'https://agentwork.local/schemas/character.json',
  'rule-data': 'https://agentwork.local/schemas/rule-data.json',
  'style-profile': 'https://agentwork.local/schemas/style-profile.json',
}

let ajv: Ajv | undefined

function getAjv(): Ajv {
  if (ajv) return ajv
  const instance = new Ajv({ allErrors: true, strict: false })
  for (const file of Object.values(SCHEMA_FILE_BY_TYPE)) {
    const doc = JSON.parse(readFileSync(resolve(schemasDir, file), 'utf8')) as { $id?: string }
    if (!doc.$id) throw new Error(`schema 缺少 $id：${file}`)
    instance.addSchema(doc, doc.$id)
  }
  ajv = instance
  return ajv
}

/** 用内置 schema 校验数据，返回问题列表（空数组 = 通过）。 */
export function validateWithSchema(type: SchemaType, data: unknown): SchemaIssue[] {
  const instance = getAjv()
  if (instance.validate(SCHEMA_IDS[type], data)) return []
  return (instance.errors ?? []).map((e) => ({
    path: e.instancePath || '/',
    message: e.message ?? '校验失败',
  }))
}
