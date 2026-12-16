import { describe, expect, test } from 'vitest'

import { endpointKey, projectShare } from '../src/project.ts'
import type { RawApiItem, RawParam } from '../src/types.ts'

function param(key: string, field_type: string, description = '', not_null = 1): RawParam {
  return { key, field_type, description, not_null }
}

function apiItem(overrides: Partial<RawApiItem>): RawApiItem {
  return {
    target_type: 'api',
    method: 'POST',
    url: 'http://localhost/v2/subuser/example',
    name: '示例',
    ...overrides,
  }
}

describe('projectShare', () => {
  test('drops shared auth query keys and empty request sections', () => {
    const share = projectShare([
      apiItem({
        url: 'http://localhost/v2/subuser/device-get-detail?appid=1&sign=x#frag',
        name: '获取设备信息',
        description: '',
        request: {
          query: {
            parameter: [param('appid', 'string'), param('token', 'string')],
          },
          body: {
            mode: 'json',
            raw_parameter: [param('user_id', 'number', '设备用户ID')],
          },
          header: { parameter: [] },
          restful: { parameter: [] },
        },
        response: {
          example: [{ expect: { name: '成功' }, raw_parameter: [param('errcode', 'number')] }],
        },
      }),
    ])

    expect(share.endpoints).toEqual({
      'POST /v2/subuser/device-get-detail': {
        name: '获取设备信息',
        request: { body: [['user_id', 'number', '设备用户ID', 1]] },
      },
    })
    expect(share.shared).toEqual({
      auth: ['appid', 'et', 'sign', 'token'],
      envelope: ['errcode', 'errmsg', 'data'],
    })
  })

  test('drops envelope rows, strips the data prefix, and drops empty examples', () => {
    const share = projectShare([
      apiItem({
        response: {
          example: [
            {
              expect: { name: '失败' },
              raw_parameter: [param('errcode', 'number', '错误码'), param('errmsg', 'string')],
            },
            {
              expect: { name: '成功' },
              raw_parameter: [
                param('errcode', 'number', '错误码'),
                param('errmsg', 'string', '返回文字描述'),
                param('data', 'object', '返回数据'),
                param('data.orders', 'array', '订单列表'),
                param('data.orders.status', 'number', '支付状态 0 未支付 1 已支付'),
                param('data.orders.charge_status', 'number', '扣费状态 0 未扣费 1 已扣费'),
                param('data.amount', 'number', '金额'),
              ],
            },
          ],
        },
      }),
    ])

    expect(share.endpoints['POST /v2/subuser/example'].responses).toEqual({
      成功: [
        ['amount', 'number', '金额', 1],
        ['orders', 'array', '订单列表', 1],
        ['orders.charge_status', 'number', '扣费状态 0 未扣费 1 已扣费', 1],
        ['orders.status', 'number', '支付状态 0 未支付 1 已支付', 1],
      ],
    })
  })

  test('sorts endpoints, params, and examples, and maps required to 1 or 0', () => {
    const share = projectShare([
      apiItem({
        method: 'get',
        url: 'http://localhost/v2/subuser/zeta',
        request: {
          body: {
            mode: 'json',
            raw_parameter: [
              param('z', 'string', '', -1),
              param('a', 'string'),
              param('m', 'string', '', 0),
            ],
          },
        },
        response: {
          example: [
            { expect: { name: '成功' }, raw_parameter: [param('data.ok', 'boolean')] },
            { expect: { name: '失败' }, raw_parameter: [param('data.reason', 'string')] },
          ],
        },
      }),
      apiItem({ method: 'post', url: 'http://localhost/v2/subuser/alpha' }),
    ])

    expect(Object.keys(share.endpoints)).toEqual(['GET /v2/subuser/zeta', 'POST /v2/subuser/alpha'])
    const zeta = share.endpoints['GET /v2/subuser/zeta']
    expect(zeta.description).toBeUndefined()
    expect(zeta.request?.body).toEqual([
      ['a', 'string', '', 1],
      ['m', 'string', '', 0],
      ['z', 'string', '', 0],
    ])
    expect(Object.keys(zeta.responses ?? {})).toEqual(['失败', '成功'])
    expect(zeta.responses?.['失败']).toEqual([['reason', 'string', '', 1]])
  })

  test('builds keys from method and path only', () => {
    expect(
      endpointKey({
        method: 'post',
        url: 'http://localhost:8080/v2/subuser/track-get?user_id=1#top',
      }),
    ).toBe('POST /v2/subuser/track-get')
    expect(endpointKey({ method: 'POST', url: '/v2/subuser/relative?x=1' })).toBe(
      'POST /v2/subuser/relative',
    )
  })

  test('keeps only API items with a URL', () => {
    const share = projectShare([
      apiItem({ target_type: 'folder', url: 'http://localhost/v2/folder' }),
      apiItem({ url: '   ' }),
      apiItem({ name: '保留', url: 'http://localhost/v2/keep' }),
    ])

    expect(Object.keys(share.endpoints)).toEqual(['POST /v2/keep'])
  })

  test('omits a request when every section is empty and responses when none survive', () => {
    const share = projectShare([
      apiItem({
        request: {
          query: { parameter: [param('appid', 'string')] },
          body: { mode: 'none', raw_parameter: [] },
        },
        response: {
          example: [{ expect: { name: '成功' }, raw_parameter: [param('errcode', 'number')] }],
        },
      }),
    ])

    expect(share.endpoints['POST /v2/subuser/example']).toEqual({ name: '示例' })
  })

  test('keeps the request body example verbatim, one entry per line', () => {
    const share = projectShare([
      apiItem({
        request: {
          body: {
            mode: 'json',
            raw: '{\r\n  "state": 1, // 0 关闭 1 开启\r\n  "user_id": 441,\r\n}',
            raw_parameter: [],
          },
        },
      }),
    ])

    expect(share.endpoints['POST /v2/subuser/example'].request).toEqual({
      bodyExample: ['{', '  "state": 1, // 0 关闭 1 开启', '  "user_id": 441,', '}'],
    })
  })

  test('omits the body example when the raw body is blank', () => {
    const share = projectShare([
      apiItem({ request: { body: { mode: 'json', raw: '  \r\n', raw_parameter: [] } } }),
    ])

    expect(share.endpoints['POST /v2/subuser/example']).toEqual({ name: '示例' })
  })

  test('keeps colliding method and path targets under numbered keys', () => {
    const share = projectShare([
      apiItem({ url: 'http://localhost/v2/account/translate/change-group', name: '设置群组翻译' }),
      apiItem({ url: 'http://localhost/v2/account/translate/change-group', name: '关闭群组翻译' }),
    ])

    expect(Object.keys(share.endpoints)).toEqual([
      'POST /v2/account/translate/change-group',
      'POST /v2/account/translate/change-group #2',
    ])
    expect(share.endpoints['POST /v2/account/translate/change-group']?.name).toBe('关闭群组翻译')
    expect(share.endpoints['POST /v2/account/translate/change-group #2']?.name).toBe('设置群组翻译')
  })
})
