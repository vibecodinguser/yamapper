import { describe, expect, it } from 'vitest'
import { isCardVisibleByCombinedFilter } from '@/lib/feeds_filter/core'

describe('FeedsFilter Core Domain (TDD slice: pure logic without DOM)', () => {
  it('isCardVisibleByCombinedFilter проверяет условие логического И между статусом и действием', () => {
    const item = { status: 'green' as const, action: 'create' as const }

    expect(isCardVisibleByCombinedFilter(item, 'all', 'all')).toBe(true)
    expect(isCardVisibleByCombinedFilter(item, 'green', 'create')).toBe(true)
    expect(isCardVisibleByCombinedFilter(item, 'green', 'delete')).toBe(false)
    expect(isCardVisibleByCombinedFilter(item, 'red', 'create')).toBe(false)
    expect(isCardVisibleByCombinedFilter(item, 'all', 'create')).toBe(true)
    expect(isCardVisibleByCombinedFilter(item, 'green', 'all')).toBe(true)
  })
})
