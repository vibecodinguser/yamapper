import { describe, expect, it } from 'vitest'
import { isValidTargetDate } from '@/lib/point_uploader'

describe('isValidTargetDate', () => {
  it('принимает корректную дату', () => {
    expect(isValidTargetDate('2026-05-27')).toBe(true)
  })

  it('отклоняет некорректный формат', () => {
    expect(isValidTargetDate('27.05.2026')).toBe(false)
    expect(isValidTargetDate('2026-13-01')).toBe(false)
  })
})
