import { describe, expect, test } from 'vitest'

import {
  formatSearch,
  formatShow,
  listEntries,
  matchEndpoints,
  selectEndpoints,
  summaryLine,
} from '../src/query.ts'
import type { ApiSnapshot } from '../src/types.ts'

function fixture(): ApiSnapshot {
  return {
    source: 'https://docs.apipost.net/docs/detail/test',
    issueId: 'test',
    shared: { auth: ['appid', 'et', 'sign', 'token'], envelope: ['errcode', 'errmsg', 'data'] },
    endpoints: {
      'POST /v2/subuser/device-get-detail': {
        name: '获取设备信息',
        description: '设备详情',
        request: {
          body: [['user_id', 'number', '设备用户ID', 1]],
          query: [['lang', 'string', '语言', 0]],
        },
        responses: {
          成功: [
            ['device.online', 'boolean', '是否在线', 0],
            ['device.product', 'string', '产品名称', 1],
          ],
          失败: [['reason', 'string', '错误原因', 0]],
        },
      },
      'POST /v2/subuser/simcard-get-all-renew-order': {
        name: '获取续费订单',
        responses: {
          成功: [['orders.status', 'number', '支付状态 0 未支付 1 已支付', 1]],
        },
      },
    },
  }
}

describe('query', () => {
  test('lists endpoints sorted by key with their name and description', () => {
    expect(listEntries(fixture())).toEqual([
      {
        key: 'POST /v2/subuser/device-get-detail',
        name: '获取设备信息',
        description: '设备详情',
      },
      { key: 'POST /v2/subuser/simcard-get-all-renew-order', name: '获取续费订单' },
    ])
    expect(summaryLine(matchEndpoints(fixture(), 'device-get-detail')[0].entry)).toBe(
      'POST /v2/subuser/device-get-detail - 获取设备信息',
    )
  })

  test('matches key, name, endpoint description, field key, and field description', () => {
    const byKey = matchEndpoints(fixture(), 'simcard-get-all-renew-order')
    expect(byKey.map((match) => match.entry.key)).toEqual([
      'POST /v2/subuser/simcard-get-all-renew-order',
    ])

    expect(matchEndpoints(fixture(), '获取设备信息')).toHaveLength(1)
    expect(matchEndpoints(fixture(), '设备详情')).toHaveLength(1)
    expect(matchEndpoints(fixture(), 'orders.status')).toHaveLength(1)
    expect(matchEndpoints(fixture(), '是否在线')).toHaveLength(1)
    expect(matchEndpoints(fixture(), 'ONLINE')).toHaveLength(1)
    expect(matchEndpoints(fixture(), 'missing-endpoint')).toEqual([])
  })

  test('returns no field hits when the endpoint itself matches', () => {
    const [match] = matchEndpoints(fixture(), 'device-get-detail')
    expect(match.hits).toEqual([])
  })

  test('returns the matching field scope for a field-only match', () => {
    const [match] = matchEndpoints(fixture(), '是否在线')
    expect(match.hits).toEqual([
      { scope: 'response 成功', param: ['device.online', 'boolean', '是否在线', 0] },
    ])
  })

  test('shows the endpoint, request, responses, and shared rows', () => {
    const matches = matchEndpoints(fixture(), 'device-get-detail')
    const output = formatShow(matches, fixture().shared)

    expect(output).toContain('POST /v2/subuser/device-get-detail - 获取设备信息')
    expect(output).toContain('  description: 设备详情')
    expect(output).toContain('    body')
    expect(output).toContain('      user_id: number (required) - 设备用户ID')
    expect(output).toContain('  responses')
    expect(output).toContain('    成功')
    expect(output).toContain('      device.product: string (required) - 产品名称')
    expect(output).toContain('    auth: appid, et, sign, token')
    expect(output).toContain('    envelope: errcode, errmsg, data')
  })

  test('separates multiple show matches', () => {
    const matches = matchEndpoints(fixture(), 'subuser')

    expect(matches).toHaveLength(2)
    expect(formatShow(matches, fixture().shared)).toContain('\n\n---\n\n')
  })

  test('search prints the endpoint line and only the matching fields', () => {
    const output = formatSearch(matchEndpoints(fixture(), '是否在线'))

    expect(output).toContain('POST /v2/subuser/device-get-detail - 获取设备信息')
    expect(output).toContain('  response 成功 device.online: boolean (optional) - 是否在线')
    expect(output).not.toContain('device.product')
  })

  test('selects key plus endpoint fields for JSON output', () => {
    const [selected] = selectEndpoints(matchEndpoints(fixture(), 'device-get-detail'))
    expect(selected.key).toBe('POST /v2/subuser/device-get-detail')
    expect(selected.name).toBe('获取设备信息')
    expect(selected.description).toBe('设备详情')
  })
})
