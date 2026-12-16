import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, test } from 'vitest'

import {
  STARTER_CONFIG,
  findConfigPath,
  loadConfig,
  sourceUrl,
} from '../src/config.ts'

const dirs: string[] = []

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'apipost-config-'))
  dirs.push(dir)
  return dir
}

function writeConfig(dir: string, text: string): string {
  const path = join(dir, 'apipost.json')
  writeFileSync(path, text)
  return path
}

describe('findConfigPath', () => {
  test('finds the config in the start directory itself', () => {
    const dir = tempDir()
    const path = writeConfig(dir, STARTER_CONFIG)
    expect(findConfigPath(dir)).toBe(path)
  })

  test('finds the nearest config walking up from a nested directory', () => {
    const parent = tempDir()
    const nested = join(parent, 'docs', 'api')
    mkdirSync(nested, { recursive: true })
    const path = writeConfig(parent, STARTER_CONFIG)
    expect(findConfigPath(nested)).toBe(path)
  })

  test('picks the nearest config when a parent also has one', () => {
    const parent = tempDir()
    writeConfig(parent, STARTER_CONFIG)
    const nested = join(parent, 'sub')
    mkdirSync(nested, { recursive: true })
    const path = writeConfig(nested, STARTER_CONFIG)
    expect(findConfigPath(join(nested, 'deeper'))).toBe(path)
  })

  test('returns undefined when no config exists at or above the start directory', () => {
    expect(findConfigPath(tempDir())).toBeUndefined()
  })
})

describe('loadConfig', () => {
  test('loads sources in config order and resolves dataDir next to the config', () => {
    const dir = tempDir()
    const path = writeConfig(
      dir,
      `{"dir": "snapshots", "sources": {"subuser": "6d697c60e879000", "account": "6b422693a869000"}}`,
    )

    const config = loadConfig(path)
    expect(config.path).toBe(path)
    expect(config.dataDir).toBe(join(dir, 'snapshots'))
    expect(config.sources).toEqual([
      { id: 'subuser', issueId: '6d697c60e879000' },
      { id: 'account', issueId: '6b422693a869000' },
    ])
  })

  test('defaults dir to api-reference and resolves it with subdirectories', () => {
    const dir = tempDir()
    const config = loadConfig(writeConfig(dir, `{"sources": {"main": "abc123"}}`))
    expect(config.dataDir).toBe(join(dir, 'api-reference'))

    const nested = loadConfig(
      writeConfig(dir, `{"dir": "docs/snapshots", "sources": {"main": "abc123"}}`),
    )
    expect(nested.dataDir).toBe(join(dir, 'docs', 'snapshots'))
  })

  test('rejects a missing or unreadable config', () => {
    expect(() => loadConfig(join(tempDir(), 'apipost.json'))).toThrow('cannot read config')
  })

  test('rejects invalid JSON and non-object roots', () => {
    const dir = tempDir()
    expect(() => loadConfig(writeConfig(dir, '{nope'))).toThrow('not valid JSON')
    expect(() => loadConfig(writeConfig(dir, '[1, 2]'))).toThrow('must be a JSON object')
    expect(() => loadConfig(writeConfig(dir, '"config"'))).toThrow('must be a JSON object')
  })

  test('rejects a missing, empty, or non-object sources mapping', () => {
    const dir = tempDir()
    expect(() => loadConfig(writeConfig(dir, '{}'))).toThrow('"sources" must map source ids')
    expect(() => loadConfig(writeConfig(dir, '{"sources": {}}'))).toThrow(
      'must contain at least one source',
    )
    expect(() => loadConfig(writeConfig(dir, '{"sources": ["subuser"]}'))).toThrow(
      '"sources" must map source ids',
    )
  })

  test('rejects bad source ids and share ids, and a bad dir', () => {
    const dir = tempDir()
    expect(() => loadConfig(writeConfig(dir, '{"sources": {"": "abc123"}}'))).toThrow(
      'source ids must not be empty',
    )
    expect(() => loadConfig(writeConfig(dir, '{"sources": {"main": ""}}'))).toThrow(
      'source "main" must map to a non-empty share id',
    )
    expect(() => loadConfig(writeConfig(dir, '{"sources": {"main": 7}}'))).toThrow(
      'source "main" must map to a non-empty share id',
    )
    expect(() => loadConfig(writeConfig(dir, '{"dir": "", "sources": {"main": "abc"}}'))).toThrow(
      '"dir" must be a non-empty string',
    )
    expect(() => loadConfig(writeConfig(dir, '{"dir": 3, "sources": {"main": "abc"}}'))).toThrow(
      '"dir" must be a non-empty string',
    )
  })
})

describe('starter config', () => {
  test('contains the two real share ids and parses through loadConfig', () => {
    const dir = tempDir()
    const path = writeConfig(dir, STARTER_CONFIG)

    const config = loadConfig(path)
    expect(config.sources).toEqual([
      { id: 'subuser', issueId: '6d697c60e879000' },
      { id: 'account', issueId: '6b422693a869000' },
    ])
    expect(config.dataDir).toBe(join(dir, 'api-reference'))
  })
})

describe('sourceUrl', () => {
  test('points at the ApiPost docs detail page for the share', () => {
    expect(sourceUrl({ id: 'subuser', issueId: '6d697c60e879000' })).toBe(
      'https://docs.apipost.net/docs/detail/6d697c60e879000',
    )
  })
})
