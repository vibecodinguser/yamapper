import { describe, expect, it } from 'vitest'
import {
  isClosedPath,
  isPointInRing,
  segmentsIntersect,
  validatePath,
} from '@/lib/geometry_validation'

const issueCodes = (coords: number[][], closed: boolean): string[] =>
  validatePath(coords, { closed }).issues.map((issue) => issue.code)

describe('validatePath', () => {
  it('не находит замечаний у простого замкнутого квадрата', () => {
    const square = [
      [37, 55],
      [38, 55],
      [38, 56],
      [37, 56],
      [37, 55],
    ]

    const result = validatePath(square, { closed: true })

    expect(result.closed).toBe(true)
    expect(result.vertexCount).toBe(5)
    expect(result.issues).toEqual([])
  })

  it('отмечает незамкнутое кольцо из замечаний извлечения', () => {
    const result = validatePath(
      [
        [37, 55],
        [38, 55],
        [38, 56],
        [37, 55],
      ],
      { closed: true, extraIssues: [{ code: 'UNCLOSED_RING', count: 1 }] },
    )

    expect(result.issues).toEqual([{ code: 'UNCLOSED_RING', count: 1 }])
  })

  it('находит нулевой сегмент и дублирующуюся вершину', () => {
    const ring = [
      [37, 55],
      [38, 55],
      [38, 55],
      [38, 56],
      [37, 55],
    ]

    expect(issueCodes(ring, true)).toEqual(['ZERO_LENGTH_SEGMENT', 'DUPLICATE_VERTEX'])
  })

  it('находит слишком короткий сегмент короче метра', () => {
    const line = [
      [37, 55],
      [37.000001, 55],
    ]

    expect(issueCodes(line, false)).toEqual(['SHORT_SEGMENT'])
  })

  it('находит коллинеарную вершину между соседями', () => {
    const line = [
      [37, 55],
      [37.001, 55],
      [37.002, 55],
    ]

    const result = validatePath(line, { closed: false })

    expect(result.issues).toEqual([{ code: 'COLLINEAR_VERTEX', count: 1, index: 1 }])
  })

  it('находит самопересечение кольца', () => {
    const bowtie = [
      [0, 0],
      [1, 1],
      [1, 0],
      [0, 1],
      [0, 0],
    ]

    expect(issueCodes(bowtie, true)).toEqual(['SELF_INTERSECTION'])
  })

  it('отмечает превышение лимита в 500 вершин', () => {
    const line = Array.from({ length: 501 }, (_, index) => [37 + index * 0.001, 55])

    expect(issueCodes(line, false)).toContain('OVER_LIMIT')
  })
})

describe('геометрические примитивы', () => {
  it('определяет замкнутость по первой и последней точке', () => {
    expect(
      isClosedPath([
        [37, 55],
        [38, 55],
        [38, 56],
        [37, 55],
      ]),
    ).toBe(true)
    expect(
      isClosedPath([
        [37, 55],
        [38, 55],
        [38, 56],
      ]),
    ).toBe(false)
  })

  it('проверяет пересечение отрезков и попадание точки в кольцо', () => {
    expect(segmentsIntersect([0, 0], [1, 1], [0, 1], [1, 0])).toBe(true)
    expect(segmentsIntersect([0, 0], [1, 0], [0, 1], [1, 1])).toBe(false)
    expect(
      isPointInRing(
        [37.5, 55.5],
        [
          [37, 55],
          [38, 55],
          [38, 56],
          [37, 56],
          [37, 55],
        ],
      ),
    ).toBe(true)
    expect(
      isPointInRing(
        [39, 55.5],
        [
          [37, 55],
          [38, 55],
          [38, 56],
          [37, 56],
          [37, 55],
        ],
      ),
    ).toBe(false)
  })
})
