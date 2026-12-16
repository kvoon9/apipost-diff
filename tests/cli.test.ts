import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, test } from 'vitest'

import { STARTER_CONFIG } from '../src/config.ts'

const CLI = fileURLToPath(new URL('../dist/cli.mjs', import.meta.url))
const FIXTURES = fileURLToPath(new URL('./fixtures', import.meta.url))
const FIXTURE_DATA_DIR = join(FIXTURES, 'api-reference')

// Every command here reads local fixtures or writes a temp config; none of
// them reach the network.
const dirs: string[] = []

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'apipost-cli-'))
  dirs.push(dir)
  return dir
}

function run(args: string[], cwd = FIXTURES) {
  return spawnSync(process.execPath, [CLI, ...args], { cwd, encoding: 'utf8' })
}

function fixtureEndpointCount(...ids: string[]): number {
  let count = 0
  for (const id of ids) {
    const snapshot = JSON.parse(readFileSync(join(FIXTURE_DATA_DIR, `${id}.json`), 'utf8'))
    count += Object.keys(snapshot.endpoints).length
  }
  return count
}

describe('CLI', () => {
  test('init writes the starter config and refuses to overwrite it', () => {
    const dir = tempDir()

    const first = run(['init'], dir)
    expect(first.status).toBe(0)
    expect(readFileSync(join(dir, 'apipost.json'), 'utf8')).toBe(STARTER_CONFIG)

    const second = run(['init'], dir)
    expect(second.status).toBe(2)
    expect(second.stderr).toContain('refusing to overwrite')
  })

  test('list prints every endpoint of every configured source', () => {
    const result = run(['list'])
    expect(result.status).toBe(0)
    const lines = result.stdout.split('\n').filter((line) => /^(GET|POST|PUT|DELETE|PATCH) /.test(line))
    expect(lines).toHaveLength(fixtureEndpointCount('subuser', 'account'))
  })

  test('list --json prints machine-readable summaries', () => {
    const result = run(['list', '--json'])
    expect(result.status).toBe(0)
    const entries = JSON.parse(result.stdout)
    expect(entries).toHaveLength(fixtureEndpointCount('subuser', 'account'))
    expect(entries[0]).toMatchObject({ key: expect.any(String), name: expect.any(String) })
  })

  test('--source restricts the command to the named sources', () => {
    const result = run(['--source', 'subuser', 'list'])
    expect(result.status).toBe(0)
    const lines = result.stdout.split('\n').filter((line) => line.includes(' - '))
    expect(lines).toHaveLength(fixtureEndpointCount('subuser'))
    expect(result.stdout).toContain('POST /v2/subuser/device-change-avatar')
    expect(result.stdout).not.toContain('/v2/account/')
  })

  test('--source rejects an unknown id with exit code 2', () => {
    const result = run(['--source', 'nope', 'list'])
    expect(result.status).toBe(2)
    expect(result.stderr).toContain('unknown source: nope')
  })

  test('show prints the full endpoint document', () => {
    const result = run(['show', 'device-get-detail'])
    expect(result.status).toBe(0)
    expect(result.stdout).toContain('POST /v2/subuser/device-get-detail')
    expect(result.stdout).toContain('user_id: number (required)')
    expect(result.stdout).toContain('auth: appid, et, sign, token')
  })

  test('show --json prints selected endpoints with their key', () => {
    const result = run(['show', '--json', 'device-get-detail'])
    expect(result.status).toBe(0)
    const [selected] = JSON.parse(result.stdout)
    expect(selected.key).toBe('POST /v2/subuser/device-get-detail')
    expect(selected.name).toBe('获取设备信息')
  })

  test('search prints only the matching fields', () => {
    const result = run(['search', 'device.online'])
    expect(result.status).toBe(0)
    expect(result.stdout).toContain('POST /v2/subuser/device-get-detail')
    expect(result.stdout).toContain('response 成功 device.online')
  })

  test('search and show exit 1 when nothing matches', () => {
    const show = run(['show', 'zzz-no-such-endpoint'])
    expect(show.status).toBe(1)
    expect(show.stderr).toContain('no endpoint matches')

    const search = run(['search', 'zzz-no-such-endpoint'])
    expect(search.status).toBe(1)
    expect(search.stderr).toContain('no endpoint matches')
  })

  test('exits 2 for an unknown command', () => {
    const result = run(['bogus'])
    expect(result.status).toBe(2)
    expect(result.stderr).toContain('unknown command: bogus')
  })

  test('exits 2 with an init hint when no config exists', () => {
    const result = run(['list'], tempDir())
    expect(result.status).toBe(2)
    expect(result.stderr).toContain('no apipost.json found')
    expect(result.stderr).toContain('apipost init')
  })

  test('--config selects an explicit config path', () => {
    const result = run(['--config', join(FIXTURES, 'apipost.json'), 'list'], tempDir())
    expect(result.status).toBe(0)
    expect(result.stdout).toContain('POST /v2/subuser/device-change-avatar')
  })

  test('--config fails with exit code 2 when the file is missing or invalid', () => {
    const missing = run(['--config', join(tempDir(), 'apipost.json'), 'list'])
    expect(missing.status).toBe(2)
    expect(missing.stderr).toContain('cannot read config')

    const dir = tempDir()
    writeFileSync(join(dir, 'broken.json'), '{nope')
    const invalid = run(['--config', join(dir, 'broken.json'), 'list'])
    expect(invalid.status).toBe(2)
    expect(invalid.stderr).toContain('not valid JSON')
  })

  test('--json does not apply to pull or diff', () => {
    expect(run(['--json', 'pull']).status).toBe(2)
    expect(run(['--json', 'diff']).status).toBe(2)
  })

  test('init rejects --source and --config', () => {
    expect(run(['init', '--source', 'subuser']).status).toBe(2)
    expect(run(['init', '--config', 'x.json']).status).toBe(2)
  })

  test('--help prints usage and --version prints the package version', () => {
    const help = run(['--help'])
    expect(help.status).toBe(0)
    expect(help.stdout).toContain('Usage:')

    const version = run(['--version'])
    expect(version.status).toBe(0)
    const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
    expect(version.stdout).toBe(`${pkg.version}\n`)
  })

  test('reads snapshots from the configured dir relative to the config file', () => {
    const dir = tempDir()
    mkdirSync(join(dir, 'docs'), { recursive: true })
    const config = join(dir, 'docs', 'apipost.json')
    writeFileSync(
      config,
      `{"dir": "../snapshots", "sources": {"subuser": "6d697c60e879000"}}`,
    )
    mkdirSync(join(dir, 'snapshots'), { recursive: true })
    writeFileSync(
      join(dir, 'snapshots', 'subuser.json'),
      readFileSync(join(FIXTURE_DATA_DIR, 'subuser.json'), 'utf8'),
    )

    const result = run(['--source', 'subuser', 'list'], join(dir, 'docs'))
    expect(result.status).toBe(0)
    expect(result.stdout).toContain('POST /v2/subuser/device-change-avatar')
  })
})
