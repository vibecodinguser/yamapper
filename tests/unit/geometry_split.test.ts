import { describe, expect, it } from 'vitest'
import { splitLineIntoParts, splitPathIntoParts, splitRingIntoParts } from '@/lib/geometry_split'

const makeLine = (count: number): number[][] =>
  Array.from({ length: count }, (_, index) => [37 + index * 0.0001, 55])

const makeCircleRing = (vertexCount: number): number[][] => {
  const ring: number[][] = []
  for (let index = 0; index < vertexCount; index += 1) {
    const angle = (2 * Math.PI * index) / vertexCount
    ring.push([
      Number((37.6 + Math.cos(angle) * 0.1).toFixed(8)),
      Number((55.7 + Math.sin(angle) * 0.1).toFixed(8)),
    ])
  }
  ring.push([...ring[0]])
  return ring
}

const pointKey = (point: number[]): string => `${point[0]},${point[1]}`

const ringArea = (ring: number[][]): number => {
  let sum = 0
  const uniqueCount = ring.length - 1
  for (let index = 0; index < uniqueCount; index += 1) {
    const current = ring[index]
    const next = ring[(index + 1) % uniqueCount]
    sum += current[0] * next[1] - next[0] * current[1]
  }
  return Math.abs(sum) / 2
}

describe('splitLineIntoParts', () => {
  it('не трогает линию не длиннее лимита', () => {
    const line = makeLine(500)
    expect(splitLineIntoParts(line)).toEqual([line])
  })

  it('делит линию 501 вершины на часть из 500 и остаток с общей точкой', () => {
    const line = makeLine(501)
    const parts = splitLineIntoParts(line)

    expect(parts.map((part) => part.length)).toEqual([500, 2])
    expect(parts[0]?.[parts[0].length - 1]).toEqual(parts[1]?.[0])
    expect(parts[0]?.[0]).toEqual(line[0])
    expect(parts[1]?.[parts[1].length - 1]).toEqual(line[line.length - 1])
  })

  it('сохраняет все исходные точки и стыкует соседние части', () => {
    const line = makeLine(1201)
    const parts = splitLineIntoParts(line)

    expect(parts).toHaveLength(3)
    for (const part of parts) {
      expect(part.length).toBeLessThanOrEqual(500)
    }
    for (let index = 0; index < parts.length - 1; index += 1) {
      expect(parts[index]?.at(-1)).toEqual(parts[index + 1]?.[0])
    }
    const restored = [...(parts[0] ?? []), ...parts.slice(1).flatMap((part) => part.slice(1))]
    expect(restored).toEqual(line)
  })
})

describe('splitRingIntoParts', () => {
  it('не трогает кольцо не длиннее лимита', () => {
    const ring = makeCircleRing(499)
    expect(ring.length).toBe(500)
    expect(splitRingIntoParts(ring)).toEqual([ring])
  })

  it('делит кольцо >500 вершин по диагонали без новых координат', () => {
    const ring = makeCircleRing(600)
    const originalPoints = new Set(ring.map(pointKey))
    const originalArea = ringArea(ring)
    const parts = splitRingIntoParts(ring)

    expect(parts).not.toBeNull()
    expect(parts).toHaveLength(2)
    for (const part of parts ?? []) {
      expect(part.length).toBeLessThanOrEqual(500)
      expect(part[0]).toEqual(part[part.length - 1])
      for (const point of part) {
        expect(originalPoints.has(pointKey(point))).toBe(true)
      }
    }
    const partSets = (parts ?? []).map((part) => new Set(part.map(pointKey)))
    const shared = new Set(
      Array.from(partSets[0] ?? []).filter((key) => partSets.every((set) => set.has(key))),
    )
    expect(shared.size).toBeGreaterThanOrEqual(2)
    const totalArea = (parts ?? []).reduce((sum, part) => sum + ringArea(part), 0)
    expect(totalArea).toBeCloseTo(originalArea, 10)
    const restoredPoints = new Set((parts ?? []).flat().map(pointKey))
    expect(restoredPoints).toEqual(originalPoints)
  })

  it('рекурсивно делит кольцо 1200 вершин на части не длиннее 500', () => {
    const ring = makeCircleRing(1200)
    const parts = splitRingIntoParts(ring)

    expect(parts).not.toBeNull()
    expect(parts?.length).toBeGreaterThanOrEqual(3)
    for (const part of parts ?? []) {
      expect(part.length).toBeLessThanOrEqual(500)
      expect(part[0]).toEqual(part[part.length - 1])
    }
  })

  it('возвращает null для самопересекающегося кольца', () => {
    const bowtie = [
      [0, 0],
      [1, 1],
      [1, 0],
      [0, 1],
      [0, 0],
    ]
    expect(splitRingIntoParts(bowtie, 4)).toBeNull()
  })

  it('определяет тип пути и возвращает части через splitPathIntoParts', () => {
    const lineParts = splitPathIntoParts(makeLine(501))
    expect(lineParts?.closed).toBe(false)
    expect(lineParts?.parts.map((part) => part.length)).toEqual([500, 2])

    const ringParts = splitPathIntoParts(makeCircleRing(600))
    expect(ringParts?.closed).toBe(true)
    expect(ringParts?.parts.every((part) => part.length <= 500)).toBe(true)
  })
})
