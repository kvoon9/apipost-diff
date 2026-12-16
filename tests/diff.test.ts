import { describe, expect, test } from 'vitest'

import { diffSnapshots, formatSourceDiff, isEmptyDiff } from '../src/diff.ts'
import type { ApiEndpoint, ApiSnapshot } from '../src/types.ts'

function snapshot(endpoints: Record<string, ApiEndpoint>): ApiSnapshot {
  return {
    source: 'https://docs.apipost.net/docs/detail/test',
    issueId: 'test',
    shared: { auth: ['appid'], envelope: ['errcode'] },
    endpoints,
  }
}

describe('diffSnapshots', () => {
  test('reports no difference for an identical share', () => {
    const endpoint: ApiEndpoint = {
      name: '获取设备信息',
      request: { body: [['user_id', 'number', '设备用户ID', 1]] },
      responses: { 成功: [['device', 'object', '设备', 1]] },
    }
    const diff = diffSnapshots(
      snapshot({ 'POST /v2/x': endpoint }),
      snapshot({ 'POST /v2/x': endpoint }),
    )

    expect(isEmptyDiff(diff)).toBe(true)
    expect(formatSourceDiff('subuser', diff)).toBe('[subuser] no API changes')
  })

  test('reports name, description, type, description, and required changes', () => {
    const before = snapshot({
      'POST /v2/x': {
        name: '旧名称',
        request: { body: [['user_id', 'string', '用户', 0]] },
        responses: { 成功: [['ok', 'boolean', '', 1]] },
      },
    })
    const after = snapshot({
      'POST /v2/x': {
        name: '新名称',
        description: '说明',
        request: { body: [['user_id', 'number', '用户 ID', 1]] },
        responses: { 成功: [['ok', 'boolean', '成功标记', 1]] },
      },
    })

    const diff = diffSnapshots(before, after)
    expect(diff.changed).toHaveLength(1)
    const lines = diff.changed[0].lines
    expect(lines).toContain('  name  旧名称 -> 新名称')
    expect(lines).toContain('  description  (empty) -> 说明')
    expect(lines).toContain('  request body user_id')
    expect(lines).toContain('    type: string -> number')
    expect(lines).toContain('    description: 用户 -> 用户 ID')
    expect(lines).toContain('    required: 0 -> 1')
    expect(lines).toContain('  response 成功 ok')
    expect(lines).toContain('    description: (empty) -> 成功标记')
  })

  test('reports added and removed endpoints and params', () => {
    const diff = diffSnapshots(
      snapshot({
        'POST /v2/keep': { name: '保留', request: { body: [['old', 'string', '', 1]] } },
        'POST /v2/removed': { name: '删除' },
      }),
      snapshot({
        'POST /v2/keep': {
          name: '保留',
          request: { body: [['new', 'number', '', 0]] },
        },
        'POST /v2/added': { name: '新增' },
      }),
    )

    expect(diff.added).toEqual(['POST /v2/added'])
    expect(diff.removed).toEqual(['POST /v2/removed'])
    expect(diff.changed).toHaveLength(1)
    expect(diff.changed[0].lines).toContain('  request body old')
    expect(diff.changed[0].lines).toContain('    removed')
    expect(diff.changed[0].lines).toContain('  request body new')
    expect(diff.changed[0].lines).toContain('    added')
  })

  test('reports response examples and fields that appear or disappear', () => {
    const diff = diffSnapshots(
      snapshot({ 'POST /v2/x': { name: 'X' } }),
      snapshot({
        'POST /v2/x': {
          name: 'X',
          responses: {
            成功: [['device', 'object', '设备', 1]],
            失败: [['errcode', 'number', '错误码', 1]],
          },
        },
      }),
    )

    const lines = diff.changed[0].lines
    expect(lines).toContain('  response 成功 device')
    expect(lines).toContain('    added')
    expect(lines).toContain('  response 失败 errcode')
    expect(lines).toContain('    added')
  })

  test('reports a changed request body example line by line', () => {
    const diff = diffSnapshots(
      snapshot({
        'POST /v2/x': {
          name: 'X',
          request: { bodyExample: ['{', '  "user_id": 441', '}'] },
        },
      }),
      snapshot({
        'POST /v2/x': {
          name: 'X',
          request: { bodyExample: ['{', '  "user_id": 441,', '  "skill": 3', '}'] },
        },
      }),
    )

    expect(diff.changed[0].lines).toEqual([
      '  request bodyExample',
      '    -   "user_id": 441',
      '    +   "user_id": 441,',
      '    +   "skill": 3',
    ])
  })

  test('formats a changed, added, and removed summary', () => {
    const diff = diffSnapshots(
      snapshot({
        'POST /v2/changed': { name: 'A' },
        'POST /v2/removed': { name: 'B' },
      }),
      snapshot({
        'POST /v2/changed': { name: 'C' },
        'POST /v2/added': { name: 'D' },
      }),
    )

    const report = formatSourceDiff('account', diff)
    expect(report).toContain('[account] 1 endpoint changed, 1 added, 1 removed')
    expect(report).toContain('changed  POST /v2/changed')
    expect(report).toContain('  name  A -> C')
    expect(report).toContain('added    POST /v2/added')
    expect(report).toContain('removed  POST /v2/removed')
  })
})
