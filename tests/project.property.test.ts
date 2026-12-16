import fc from 'fast-check'
import { describe, expect, test } from 'vitest'
import { projectShare } from '../src/project.ts'
import type { RawApiItem } from '../src/types.ts'

function apiItem(raw: string): RawApiItem {
  return {
    target_type: 'api',
    method: 'POST',
    url: 'http://localhost/v2/example',
    name: '示例',
    request: { body: { mode: 'json', raw, raw_parameter: [] } },
  }
}

function exampleLines(raw: string): string[] | undefined {
  return projectShare([apiItem(raw)]).endpoints['POST /v2/example']?.request?.bodyExample
}

describe('projectBodyExample properties', () => {
  test('never keeps carriage returns or blank edge lines', () => {
    fc.assert(
      fc.property(fc.string(), (raw) => {
        const lines = exampleLines(raw)
        if (lines === undefined) return
        expect(lines.length).toBeGreaterThan(0)
        expect(lines.every((line) => !line.includes('\r'))).toBe(true)
        expect(lines[0]?.trim()).not.toBe('')
        expect(lines.at(-1)?.trim()).not.toBe('')
      }),
    )
  })

  test('is idempotent when the lines are joined back into a body', () => {
    fc.assert(
      fc.property(fc.string(), (raw) => {
        const lines = exampleLines(raw)
        if (lines === undefined) return
        expect(exampleLines(lines.join('\n'))).toEqual(lines)
      }),
    )
  })

  test('treats whitespace-only bodies as absent', () => {
    fc.assert(
      fc.property(fc.stringMatching(/^[ \t\r\n]*$/), (raw) => {
        expect(exampleLines(raw)).toBeUndefined()
      }),
    )
  })

  test('keeps one line per raw line and preserves comments', () => {
    fc.assert(
      fc.property(
        fc.constantFrom('// note', '/* note */', '// 0 关闭 1 开启', 'a // b'),
        (comment) => {
          const lines = exampleLines(`{\n  "a": 1, ${comment}\n}`)
          expect(lines).toEqual(['{', `  "a": 1, ${comment}`, '}'])
        },
      ),
    )
  })
})
