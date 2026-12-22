/**
 * Перекраска нативных цветных элементов на canvas карты.
 *
 * Выделение объектов, линия трассировки, подсветка правок и вершин рисуются
 * Яндекс.Картами на canvas и задаются строками цветов в стилях редактора.
 * CSS туда не достаёт, поэтому подменяем только известные акцентные цвета
 * при установке `strokeStyle`/`fillStyle`.
 */

import type { ColorVisionScheme } from '@/lib/color_vision_scheme'

export type CanvasColorScheme = ColorVisionScheme

const SCHEME_ATTRIBUTE = 'data-yamapper-color-scheme'

const SCHEME_PALETTES: Record<
  CanvasColorScheme,
  { accent: string; success: string; warning: string; error: string }
> = {
  protanopia: {
    accent: '#e69f00',
    success: '#0072b2',
    warning: '#f0e442',
    error: '#d55e00',
  },
  deuteranopia: {
    accent: '#e69f00',
    success: '#009e73',
    warning: '#f0e442',
    error: '#d55e00',
  },
  tritanopia: {
    accent: '#e69f00',
    success: '#009e73',
    warning: '#cc79a7',
    error: '#d55e00',
  },
}

type ColorRole = 'accent' | 'success' | 'warning' | 'error'

const SOURCE_ROLE: Readonly<Record<string, ColorRole>> = {
  ff1818: 'error',
  ff0000: 'error',
  f00: 'error',
  ff7070: 'error',
  ff0a0a: 'error',
  ff3d3d: 'error',
  '3eeec7': 'success',
  '0f0': 'success',
  '00ff00': 'success',
  '629f2d': 'success',
  '88cd4c': 'success',
  '337c40': 'success',
  ff0: 'accent',
  ffff00: 'accent',
  ffdb4d: 'accent',
  ffe680: 'accent',
  ffe066: 'accent',
  ffeb99: 'accent',
  ff6c02: 'warning',
  ff974d: 'warning',
}

type Rgb = { r: number; g: number; b: number; a: number }

const clampByte = (value: number): number => Math.max(0, Math.min(255, Math.round(value)))

const parseHex = (hex: string): Rgb | null => {
  const normalized = hex.toLowerCase()
  if (!/^[0-9a-f]{3,4}$|^[0-9a-f]{6}$|^[0-9a-f]{8}$/.test(normalized)) return null
  if (normalized.length <= 4) {
    return {
      r: Number.parseInt(normalized[0] + normalized[0], 16),
      g: Number.parseInt(normalized[1] + normalized[1], 16),
      b: Number.parseInt(normalized[2] + normalized[2], 16),
      a: normalized.length === 4 ? Number.parseInt(normalized[3] + normalized[3], 16) / 255 : 1,
    }
  }
  return {
    r: Number.parseInt(normalized.slice(0, 2), 16),
    g: Number.parseInt(normalized.slice(2, 4), 16),
    b: Number.parseInt(normalized.slice(4, 6), 16),
    a: normalized.length === 8 ? Number.parseInt(normalized.slice(6, 8), 16) / 255 : 1,
  }
}

const parseRgbFunction = (value: string): Rgb | null => {
  const match = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)$/.exec(
    value,
  )
  if (!match) return null
  return {
    r: clampByte(Number(match[1])),
    g: clampByte(Number(match[2])),
    b: clampByte(Number(match[3])),
    a: match[4] === undefined ? 1 : Math.max(0, Math.min(1, Number(match[4]))),
  }
}

const parseColor = (value: string): Rgb | null => {
  const trimmed = value.trim()
  if (trimmed.startsWith('#')) return parseHex(trimmed.slice(1))
  if (/^(rgb|rgba)\(/i.test(trimmed)) return parseRgbFunction(trimmed)
  return parseHex(trimmed)
}

const toRgba = ({ r, g, b, a }: Rgb): string => {
  if (a >= 0.999)
    return `#${[r, g, b].map((v) => clampByte(v).toString(16).padStart(2, '0')).join('')}`
  return `rgba(${clampByte(r)}, ${clampByte(g)}, ${clampByte(b)}, ${Math.round(a * 1000) / 1000})`
}

const roleKeyOf = (rgb: Rgb): ColorRole | null => {
  for (const [key, role] of Object.entries(SOURCE_ROLE)) {
    const parsed = parseHex(key)
    if (parsed && parsed.r === rgb.r && parsed.g === rgb.g && parsed.b === rgb.b) return role
  }
  return null
}

/**
 * Возвращает цвет по схеме или исходное значение, если цвет не относится
 * к известным акцентным/семантическим цветам.
 */
export const mapCanvasColor = (value: unknown, scheme: CanvasColorScheme | null): unknown => {
  if (!scheme || typeof value !== 'string') return value
  const source = parseColor(value)
  if (!source) return value
  const role = roleKeyOf(source)
  if (!role) return value
  const target = parseHex(SCHEME_PALETTES[scheme][role].slice(1))
  if (!target) return value
  return toRgba({ ...target, a: source.a })
}

const getSchemeFromDocument = (): CanvasColorScheme | null => {
  const value = document.documentElement?.getAttribute(SCHEME_ATTRIBUTE) ?? null
  return value === 'protanopia' || value === 'deuteranopia' || value === 'tritanopia' ? value : null
}

type CanvasSchemeOptions = {
  /** Вызывается при смене схемы; нужен, чтобы перерисовать карту. */
  onChange?: () => void
}

/**
 * Подменяет установку цветов у 2D-контекста canvas и следит за атрибутом
 * схемы на `<html>`. Возвращает функцию отключения.
 */
export const installColorVisionSchemeCanvas = ({
  onChange,
}: CanvasSchemeOptions = {}): (() => void) => {
  if (typeof CanvasRenderingContext2D === 'undefined') return () => {}
  const prototype = CanvasRenderingContext2D.prototype
  const strokeDescriptor = Object.getOwnPropertyDescriptor(prototype, 'strokeStyle')
  const fillDescriptor = Object.getOwnPropertyDescriptor(prototype, 'fillStyle')
  if (!strokeDescriptor?.set || !fillDescriptor?.set) return () => {}

  let scheme = getSchemeFromDocument()
  const wrapDescriptor = (descriptor: PropertyDescriptor): PropertyDescriptor => ({
    configurable: descriptor.configurable,
    enumerable: descriptor.enumerable,
    get: descriptor.get,
    set(next: unknown) {
      descriptor.set?.call(this, mapCanvasColor(next, scheme))
    },
  })

  Object.defineProperty(prototype, 'strokeStyle', wrapDescriptor(strokeDescriptor))
  Object.defineProperty(prototype, 'fillStyle', wrapDescriptor(fillDescriptor))

  let observer: MutationObserver | null = null
  if (typeof MutationObserver !== 'undefined' && document.documentElement) {
    observer = new MutationObserver(() => {
      const next = getSchemeFromDocument()
      if (next === scheme) return
      scheme = next
      onChange?.()
    })
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: [SCHEME_ATTRIBUTE],
    })
  }

  return () => {
    observer?.disconnect()
    Object.defineProperty(prototype, 'strokeStyle', strokeDescriptor)
    Object.defineProperty(prototype, 'fillStyle', fillDescriptor)
  }
}
