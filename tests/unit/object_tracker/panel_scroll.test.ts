/**
 * Раскладка панели наблюдения: где живёт прокрутка.
 *
 * Панель стоит в чужом flex-острове рядом с нативным содержимым вкладки.
 * При большом количестве объектов список переставал прокручиваться: панель
 * растягивалась по содержимому (`min-height: auto` у flex-элемента), вылезала
 * за остров, а обрезать её было нечему — `overflow: auto` на самой панели
 * срабатывал только тогда, когда её высота ограничена.
 *
 * happy-dom не считает раскладку, поэтому проверяем ровно то, от чего она
 * зависит: ограничение высоты у панели, обрезка у неё и прокрутка у списка.
 */
import { describe, expect, it } from 'vitest'
import { TRACKER_STYLES } from '@/lib/object_tracker/ui/styles'

/** Тела всех правил для селектора (включая правила внутри @supports). */
const ruleFor = (selector: string): string => {
  // Комментарии попадают в «селектор» между правилами — убираем их заранее.
  const css = TRACKER_STYLES.replaceAll(/\/\*[\s\S]*?\*\//g, '')
  const bodies: string[] = []
  for (const [, selectors = '', body = ''] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const parts = selectors.split(',').map((part) => part.trim())
    if (parts.includes(selector)) {
      bodies.push(body.replaceAll(/\s+/g, ' ').trim())
    }
  }
  return bodies.join('; ')
}

describe('object_tracker: прокрутка панели', () => {
  it('панель ограничена по высоте, а не растягивается бесконечно', () => {
    const panel = ruleFor('.nmap-ot-panel')

    // Родитель в острове редактора не отдаёт панели высоту, поэтому
    // `height`/`flex` не работают: ограничение даёт только `max-height`.
    expect(panel).toContain('max-height')
    expect(panel).toContain('display: flex')
    expect(panel).toContain('flex-direction: column')
  })

  it('прокручивается список, а не шапка с режимами', () => {
    const panel = ruleFor('.nmap-ot-panel')
    const body = ruleFor('.nmap-ot-body')

    expect(panel).toContain('overflow: hidden')
    expect(panel).not.toContain('overflow: auto')
    expect(body).toContain('overflow-y: auto')
    expect(body).toContain('min-height: 0')
    expect(body).toContain('flex: 1 1 auto')
  })

  it('скроллбар списка выглядит как нативный nk-scrollable', () => {
    // Замер живой страницы 08.12.2026: ползунок nk-scrollable — 4px, радиус
    // 2px, вплотную к краю, #000 на 40%. Сайдбар не получает view_dark, поэтому
    // в тёмной теме ползунок остаётся тёмным. Любая рамка/отступ добавляется
    // к 4px и делает полосу толще нативной — их быть не должно.
    //
    expect(ruleFor('.nmap-ot-body::-webkit-scrollbar')).toContain('width: 4px')
    const thumb = ruleFor('.nmap-ot-body::-webkit-scrollbar-thumb')
    expect(thumb).toContain('background: rgb(0 0 0 / 40%)')
    expect(thumb).toContain('border-radius: 2px')
    expect(thumb).not.toMatch(/(^|;)\s*border(?!-radius)/)

    // Стандартные свойства заведены только внутри @supports для Firefox.
    const supportsBlocks = [
      ...TRACKER_STYLES.replaceAll(/\/\*[\s\S]*?\*\//g, '').matchAll(
        /@supports[^{]+\{([\s\S]*?)\n\s{4}\}/g,
      ),
    ].map((m) => m[1])
    const ffBlock = supportsBlocks.find((b) => b.includes('scrollbar-width'))
    expect(ffBlock).toContain('.nmap-ot-body')
    expect(ffBlock).toContain('scrollbar-width: thin')
    expect(ffBlock).toContain('scrollbar-color: rgb(0 0 0 / 40%)')
    // Вне @supports стандартных свойств быть не должно.
    const baseBody = ruleFor('.nmap-ot-body').split('; scrollbar-width')[0]
    expect(baseBody).not.toContain('scrollbar-width')

    // Белый ползунок в тёмной теме не заводим: нативный сайдбар его не применяет.
    expect(TRACKER_STYLES).not.toContain('rgb(255 255 255 / 40%)')
  })
})
