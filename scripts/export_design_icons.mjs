/**
 * Выгрузка глифов расширения в SVG для Figma.
 *
 * Берёт инлайн-SVG прямо из исходников (content scripts, панель, слой заметок),
 * поэтому иконки в макете не расходятся с тем, что рисует расширение. Рядом с
 * файлами кладёт сводный лист `sheet.svg` и превью `index.html`.
 *
 *   node scripts/export_design_icons.mjs
 *
 * Скрипт одноразовый: результат — статика в `design/icons/`, в сборку не входит.
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { BUILTIN_ICON_VIEWBOX, BUILTIN_ICONS } from '../lib/notes/icons/builtin.ts'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const OUT = path.join(ROOT, 'design/icons')

const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8')

/** n-й инлайн-SVG из файла исходников. */
const extractSvg = (file, index = 0) => {
  const src = read(file)
  const found = [...src.matchAll(/<svg[\s\S]*?<\/svg>/g)].map((m) => m[0])
  if (!found[index]) throw new Error(`не найден SVG #${index} в ${file} (всего ${found.length})`)
  return found[index]
}

/** Приводит разметку к виду, который стабильно открывает Figma. */
const normalize = (svg) => {
  let out = svg
    .replace(/\s+style="[^"]*"/g, '')
    .replace(/\s+aria-hidden="[^"]*"/g, '')
    .replace(/\s+focusable="[^"]*"/g, '')
    .replace(/\s+className="[^"]*"/g, '')
    .replace(/\s+/g, ' ')
    .replace(/\s+>/g, '>')
    .trim()

  if (!/xmlns=/.test(out)) {
    out = out.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"')
  }

  const box = out.match(/viewBox="0 0 ([\d.]+) ([\d.]+)"/)
  if (!box) throw new Error(`нет viewBox: ${out.slice(0, 80)}`)
  const [, w, h] = box
  if (!/\swidth=/.test(out)) out = out.replace('<svg', `<svg width="${w}"`)
  if (!/\sheight=/.test(out)) out = out.replace('<svg', `<svg height="${h}"`)
  return out
}

/** Собирает SVG из частей (для глифов, живущих в JSX). */
const svgOf = ({ w, h, attrs = '', inner }) =>
  normalize(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" ${attrs}>${inner}</svg>`,
  )

const icons = []

const add = ({ group, slug, title, source, kind, svg, note }) => {
  icons.push({ group, slug, title, source, kind, svg: normalize(svg), note })
}

// ─── Наши элементы интерфейса ────────────────────────────────────────────────

add({
  group: 'app',
  slug: 'go-to-service',
  title: 'Геосервисы',
  source: 'lib/go_to_service_button.ts',
  kind: 'кнопка на карте',
  svg: extractSvg('lib/go_to_service_button.ts'),
})
add({
  group: 'app',
  slug: 'go-to-split',
  title: 'Раздельный вид с Nakarte',
  source: 'lib/go_to_split_button.ts',
  kind: 'кнопка на карте',
  svg: extractSvg('lib/go_to_split_button.ts'),
})
add({
  group: 'app',
  slug: 'notes-notebook',
  title: 'Заметки (блокнот)',
  source: 'lib/notes_button.ts',
  kind: 'кнопка тулбара',
  svg: extractSvg('lib/notes_button.ts'),
})
add({
  group: 'app',
  slug: 'polygon-upload',
  title: 'Загрузка полигона',
  source: 'lib/polygon_upload_button.ts',
  kind: 'кнопка тулбара',
  svg: extractSvg('lib/polygon_upload_button.ts'),
})
add({
  group: 'app',
  slug: 'nspd-map',
  title: 'НСПД',
  source: 'lib/nspd/nspd_button.ts',
  kind: 'кнопка тулбара',
  svg: extractSvg('lib/nspd/nspd_button.ts'),
})
add({
  group: 'app',
  slug: 'upload-arrow',
  title: 'Стрелка «в Блокнот картографа»',
  source: 'lib/nspd/dom_ui.ts',
  kind: 'глиф кнопки',
  svg: extractSvg('lib/nspd/dom_ui.ts'),
})
add({
  group: 'app',
  slug: 'settings-gear',
  title: 'Настройки',
  source: 'lib/settings_popup/icon.ts',
  kind: 'кнопка в шапке редактора',
  svg: extractSvg('lib/settings_popup/icon.ts'),
})
add({
  group: 'app',
  slug: 'notes-edit-pencil',
  title: 'Редактировать заметку',
  source: 'lib/notes_panel/edit_button.ts',
  kind: 'кнопка на карте',
  svg: extractSvg('lib/notes_panel/edit_button.ts'),
})
add({
  group: 'app',
  slug: 'menu-grip',
  title: 'Ручка перетаскивания пункта меню',
  source: 'lib/go_to/menu_dom.ts',
  kind: 'глиф списка',
  svg: extractSvg('lib/go_to/menu_dom.ts'),
})
add({
  group: 'app',
  slug: 'group-chevron',
  title: 'Стрелка группы заметок',
  source: 'components/notes_panel/GroupIcons.tsx',
  kind: 'глиф списка',
  svg: svgOf({
    w: 24,
    h: 24,
    attrs:
      'fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"',
    inner: '<path d="M6 9l6 6 6-6"/>',
  }),
})
add({
  group: 'app',
  slug: 'group-pencil',
  title: 'Карандаш группы заметок',
  source: 'components/notes_panel/GroupIcons.tsx',
  kind: 'глиф списка',
  svg: svgOf({
    w: 24,
    h: 24,
    attrs: 'fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"',
    inner: '<path d="M4 20h4L19 9a2.1 2.1 0 0 0-3-3L5 17v3z"/>',
  }),
})
add({
  group: 'app',
  slug: 'cut-scissors',
  title: 'Разрез растительности / гидрографии',
  source: 'lib/cut/button.ts',
  kind: 'кнопка в тулбаре редактора',
  svg: extractSvg('lib/cut/button.ts'),
  note: 'Залитый путь 22×22 в стиле нативных иконок редактора.',
})
add({
  group: 'app',
  slug: 'nudge-arrows',
  title: 'Сдвиг объекта стрелками',
  source: 'lib/nudge/button.ts',
  kind: 'кнопка в тулбаре редактора',
  svg: extractSvg('lib/nudge/button.ts'),
  note: 'Залитый путь 22×22 в стиле нативных иконок редактора.',
})

// ─── Нативные глифы редактора, воспроизведённые в коде ───────────────────────

add({
  group: 'nmaps',
  slug: 'close',
  title: 'Закрыть панель',
  source: 'components/Header.tsx',
  kind: 'нативная иконка nk-icon_id_close',
  svg: svgOf({
    w: 22,
    h: 22,
    inner:
      '<path fill="currentColor" d="m9.586 11-5.44-5.44a.5.5 0 0 1 0-.706l.708-.708a.5.5 0 0 1 .707 0L11 9.586l5.44-5.44a.5.5 0 0 1 .706 0l.708.708a.5.5 0 0 1 0 .707L12.414 11l5.44 5.44a.5.5 0 0 1 0 .706l-.708.708a.5.5 0 0 1-.707 0L11 12.414l-5.44 5.44a.5.5 0 0 1-.706 0l-.708-.708a.5.5 0 0 1 0-.707z"/>',
  }),
  note: 'Дословный контур редактора: тонкий крест 1px на боксе 22px, заливка currentColor.',
})

const COMMIT = [
  ['commit-published', 'Правка опубликована', 0],
  ['commit-approved', 'Правка одобрена (зелёная)', 1],
  ['commit-pending', 'Правка на проверке (жёлтая)', 2],
  ['commit-rejected', 'Правка отклонена (красная)', 3],
]
for (const [slug, title, index] of COMMIT) {
  add({
    group: 'nmaps',
    slug,
    title,
    source: 'lib/nmaps_commit_state_icons.ts',
    kind: 'нативная иконка nk-icon_id_commit-*',
    svg: extractSvg('lib/nmaps_commit_state_icons.ts', index),
    note: 'Цветной кружок 22×22 с белым глифом — цвета зашиты в редакторе.',
  })
}
add({
  group: 'nmaps',
  slug: 'moderator',
  title: 'Модератор',
  source: 'lib/nmaps_commit_state_icons.ts',
  kind: 'нативная иконка nk-icon_id_moderator',
  svg: extractSvg('lib/nmaps_commit_state_icons.ts', 4),
})
add({
  group: 'nmaps',
  slug: 'delete-small',
  title: 'Удалить объект из списка',
  source: 'lib/object_tracker/ui/object_row.ts',
  kind: 'нативная иконка nk-icon_id_delete-small',
  svg: extractSvg('lib/object_tracker/ui/object_row.ts'),
})
add({
  group: 'nmaps',
  slug: 'reload',
  title: 'Обновить список',
  source: 'lib/object_tracker/ui/panel.ts',
  kind: 'нативная иконка nk-icon_id_reload',
  svg: extractSvg('lib/object_tracker/ui/panel.ts'),
})

// ─── Виды заметок ────────────────────────────────────────────────────────────

const KIND_PATHS = {
  Point: 'M12 21s-6-5.686-6-10a6 6 0 1 1 12 0c0 4.314-6 10-6 10z',
  Line: 'M4 19 9 8l5 6 6-11',
  Polygon: 'M4 8l8-4 8 6-3 10H7z',
  Square: 'M4 5h16v14H4z',
  Circle: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z',
}
const KIND_TITLES = {
  Point: 'Точка',
  Line: 'Линия',
  Polygon: 'Полигон',
  Square: 'Квадрат',
  Circle: 'Круг',
}
for (const [kind, d] of Object.entries(KIND_PATHS)) {
  add({
    group: 'notes/kinds',
    slug: kind.toLowerCase(),
    title: `Вид заметки: ${KIND_TITLES[kind]}`,
    source: 'components/notes_panel/NoteKindIcon.tsx',
    kind: 'глиф строки списка',
    svg: svgOf({
      w: 24,
      h: 24,
      attrs:
        'fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"',
      inner: `<path d="${d}"/>`,
    }),
  })
}

// ─── Встроенные иконки заметок (lucide, ISC) ─────────────────────────────────

const shapeMarkup = (icon) =>
  icon.shapes
    .map(({ tag, attrs }) => {
      const a = Object.entries(attrs)
        .map(([k, v]) => `${k}="${v}"`)
        .join(' ')
      return `<${tag} ${a}/>`
    })
    .join('')

for (const icon of BUILTIN_ICONS) {
  add({
    group: 'notes/builtin',
    slug: icon.id,
    title: `Иконка заметки: ${icon.id}`,
    source: 'lib/notes/icons/builtin.ts',
    kind: 'глиф выбора иконки',
    svg: svgOf({
      w: BUILTIN_ICON_VIEWBOX,
      h: BUILTIN_ICON_VIEWBOX,
      attrs:
        'fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"',
      inner: shapeMarkup(icon),
    }),
  })
}

// ─── Значки, которые рисует карта ────────────────────────────────────────────

const pointMarker = (size = 20) => {
  const radius = size / 2 - 3
  return svgOf({
    w: size,
    h: size,
    inner:
      `<circle cx="${size / 2}" cy="${size / 2}" r="${radius + 2}" fill="#ffffff" fill-opacity="0.9"/>` +
      `<circle cx="${size / 2}" cy="${size / 2}" r="${radius}" fill="#2f7fd6"/>`,
  })
}
add({
  group: 'map',
  slug: 'point-marker',
  title: 'Маркер точки (цвет заметки — заливка)',
  source: 'lib/notes_layer/objects.ts',
  kind: 'значок на карте',
  svg: pointMarker(),
  note: 'Цвет в примере — #2f7fd6; в приложении подставляется цвет заметки.',
})

const clusterIcon = (count) => {
  const size = count >= 100 ? 44 : count >= 20 ? 38 : count >= 5 ? 32 : 26
  const radius = size / 2
  const fontSize = size <= 26 ? 12 : size <= 38 ? 13 : 14
  return svgOf({
    w: size,
    h: size,
    inner:
      `<circle cx="${radius}" cy="${radius}" r="${radius - 1}" fill="#2f3b45" fill-opacity="0.92" stroke="#ffffff" stroke-width="2"/>` +
      `<text x="${radius}" y="${radius}" fill="#ffffff" font-family="Arial, Helvetica, sans-serif" font-size="${fontSize}" font-weight="600" text-anchor="middle" dominant-baseline="central">${count}</text>`,
  })
}
for (const count of [3, 12, 42, 128]) {
  add({
    group: 'map',
    slug: `cluster-${count}`,
    title: `Кластер: ${count} объектов`,
    source: 'lib/notes_layer/cluster_object.ts',
    kind: 'значок на карте',
    svg: clusterIcon(count),
  })
}

const HATCH = {
  diagonal: 'M-2 10 L10 -2',
  'back-diagonal': 'M-2 -2 L10 10',
  grid: 'M-2 10 L10 -2 M-2 -2 L10 10',
  horizontal: 'M0 4 H8',
}
for (const [name, d] of Object.entries(HATCH)) {
  add({
    group: 'map/hatch',
    slug: name,
    title: `Штриховка: ${name}`,
    source: 'lib/notes_layer/objects.ts',
    kind: 'паттерн заливки',
    svg: svgOf({
      w: 8,
      h: 8,
      inner: `<path d="${d}" stroke="#2f7fd6" stroke-width="2"/>`,
    }),
    note: 'Тайл 8×8 повторяется как fillImageHref; в примере — цвет заметки.',
  })
}
add({
  group: 'map/hatch',
  slug: 'dots',
  title: 'Штриховка: точки',
  source: 'lib/notes_layer/objects.ts',
  kind: 'паттерн заливки',
  svg: svgOf({ w: 8, h: 8, inner: '<circle cx="4" cy="4" r="1" fill="#2f7fd6"/>' }),
  note: 'Тайл 8×8 повторяется как fillImageHref; в примере — цвет заметки.',
})

// ─── Запись файлов ───────────────────────────────────────────────────────────

fs.rmSync(OUT, { recursive: true, force: true })
for (const icon of icons) {
  const dir = path.join(OUT, icon.group)
  fs.mkdirSync(dir, { recursive: true })
  const body = icon.svg.replace(/^<svg /, '<svg ')
  fs.writeFileSync(
    path.join(dir, `${icon.slug}.svg`),
    `<?xml version="1.0" encoding="UTF-8"?>\n${body}\n`,
  )
}

// ─── Сводный лист для Figma ──────────────────────────────────────────────────

const groups = [...new Set(icons.map((i) => i.group))]
const CELL = 84
const PAD = 24
const LABEL_H = 22
const COLS = 8
const SHEET_W = PAD * 2 + COLS * CELL

const parts = []
const defs = []
let y = PAD + 8
parts.push(
  `<text x="${PAD}" y="${y}" font-family="Arial, Helvetica, sans-serif" font-size="20" font-weight="700" fill="#111">YaMapper · элементы редактора карты</text>`,
)
y += 26
parts.push(
  `<text x="${PAD}" y="${y}" font-family="Arial, Helvetica, sans-serif" font-size="11" fill="#666">${icons.length} глифов · натуральные размеры в исходных файлах, на листе приведены к ячейке ${CELL}px</text>`,
)
y += 24

for (const group of groups) {
  const list = icons.filter((i) => i.group === group)
  y += 18
  parts.push(
    `<text x="${PAD}" y="${y}" font-family="Arial, Helvetica, sans-serif" font-size="13" font-weight="700" fill="#0b5cad">${group}</text>`,
  )
  parts.push(
    `<line x1="${PAD}" y1="${y + 6}" x2="${SHEET_W - PAD}" y2="${y + 6}" stroke="#d8e2ec" stroke-width="1"/>`,
  )
  y += 14

  list.forEach((icon, index) => {
    const col = index % COLS
    const row = Math.floor(index / COLS)
    const x = PAD + col * CELL
    const top = y + row * (CELL + LABEL_H)
    const box = icon.svg.match(/viewBox="0 0 ([\d.]+) ([\d.]+)"/)
    const w = Number(box[1])
    const h = Number(box[2])
    const scale = Math.min(56 / w, 56 / h)
    const dx = x + (CELL - w * scale) / 2
    const dy = top + (56 - h * scale) / 2
    const inner = icon.svg.replace(/^<svg[^>]*>/, '').replace(/<\/svg>$/, '')
    // Презентационные атрибуты живут на корне <svg>: без переноса на <g>
    // контурные глифы заливаются чёрным. Берём только атрибуты корневого тега.
    const rootTag = icon.svg.match(/^<svg[^>]*>/)[0]
    const rootAttrs = [
      ...rootTag.matchAll(
        /\s(fill|stroke|stroke-width|stroke-linecap|stroke-linejoin|fill-rule)="([^"]*)"/g,
      ),
    ]
      .map((m) => `${m[1]}="${m[2]}"`)
      .join(' ')

    if (icon.group === 'map/hatch') {
      // Штриховка — тайл с выходом за viewBox: на листе показываем замощение,
      // иначе линии обрезаются и паттерн не читается.
      const patternId = `hatch-${icon.slug}`
      defs.push(
        `<pattern id="${patternId}" width="${w * 4}" height="${h * 4}" patternUnits="userSpaceOnUse"><g transform="scale(4)" ${rootAttrs}>${inner}</g></pattern>`,
      )
      parts.push(
        `<rect x="${x + 14}" y="${top + 4}" width="56" height="48" fill="#eef4fa" stroke="#d8e2ec"/>`,
      )
      parts.push(
        `<rect x="${x + 14}" y="${top + 4}" width="56" height="48" fill="url(#${patternId})"/>`,
      )
    } else {
      parts.push(
        `<g transform="translate(${dx.toFixed(2)} ${dy.toFixed(2)}) scale(${scale.toFixed(4)})" ${rootAttrs}>${inner}</g>`,
      )
    }
    parts.push(
      `<text x="${x + CELL / 2}" y="${top + 56 + 13}" font-family="Arial, Helvetica, sans-serif" font-size="9" fill="#333" text-anchor="middle">${icon.slug}</text>`,
    )
    parts.push(
      `<text x="${x + CELL / 2}" y="${top + 56 + 23}" font-family="Arial, Helvetica, sans-serif" font-size="8" fill="#999" text-anchor="middle">${w}×${h}</text>`,
    )
  })
  y += Math.ceil(list.length / COLS) * (CELL + LABEL_H)
}

const sheetH = y + PAD
const sheet = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${SHEET_W}" height="${sheetH}" viewBox="0 0 ${SHEET_W} ${sheetH}">
<rect width="${SHEET_W}" height="${sheetH}" fill="#ffffff"/>
${defs.length ? `<defs>${defs.join('')}</defs>` : ''}
${parts.join('\n')}
</svg>
`
fs.writeFileSync(path.join(OUT, 'sheet.svg'), sheet)

// ─── HTML-превью ─────────────────────────────────────────────────────────────

const cards = icons
  .map((icon) => {
    const inline = icon.svg.replace(/\swidth="[^"]*"/, '').replace(/\sheight="[^"]*"/, '')
    return `<figure class="card" data-name="${icon.slug} ${icon.title} ${icon.group}">
  <div class="glyphs">
    <span class="g g22">${inline}</span>
    <span class="g g44">${inline}</span>
    <span class="g g44 dark">${inline}</span>
  </div>
  <figcaption>
    <b>${icon.slug}</b>
    <code>${icon.group}/${icon.slug}.svg</code>
    <small>${icon.title}</small>
    <small class="src">${icon.source}</small>
  </figcaption>
  <button type="button" data-copy="${encodeURIComponent(icon.svg)}">copy svg</button>
</figure>`
  })
  .join('\n')

const html = `<!doctype html>
<html lang="ru">
<head>
<meta charset="utf-8">
<title>YaMapper · иконки для Figma</title>
<style>
  :root { color-scheme: light dark; --line: #e2e8ee; }
  * { box-sizing: border-box; }
  body { margin: 0; padding: 32px; font: 14px/1.4 -apple-system, "YS Text", Arial, sans-serif; background: #fff; color: #111; }
  h1 { font-size: 22px; margin: 0 0 4px; }
  .sub { color: #666; margin: 0 0 20px; }
  .bar { display: flex; gap: 12px; align-items: center; margin-bottom: 20px; flex-wrap: wrap; }
  input[type=search] { padding: 7px 10px; border: 1px solid var(--line); border-radius: 8px; min-width: 280px; font: inherit; }
  .hint { color: #666; font-size: 12px; }
  .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(196px, 1fr)); gap: 12px; }
  .card { margin: 0; padding: 12px; border: 1px solid var(--line); border-radius: 12px; position: relative; }
  .glyphs { display: flex; gap: 10px; align-items: center; justify-content: space-between; margin-bottom: 10px; }
  .g { display: grid; place-items: center; color: #000; }
  .g22 svg { width: 22px; height: 22px; }
  .g44 svg { width: 44px; height: 44px; }
  .dark { background: #2b3138; border-radius: 8px; padding: 6px; color: #fff; }
  .dark svg { width: 32px; height: 32px; }
  figcaption { display: flex; flex-direction: column; gap: 2px; }
  code { font-size: 11px; color: #0b5cad; }
  small { color: #555; font-size: 12px; }
  .src { color: #999; font-size: 11px; }
  button { position: absolute; top: 8px; right: 8px; font-size: 10px; padding: 3px 6px; border: 1px solid var(--line); border-radius: 6px; background: #f7f9fb; cursor: pointer; opacity: 0; transition: opacity .15s; }
  .card:hover button { opacity: 1; }
</style>
</head>
<body>
<h1>YaMapper · элементы редактора карты</h1>
<p class="sub">${icons.length} SVG · натуральный размер 22px, увеличенный 44px и на тёмном фоне. Файлы лежат рядом: <code>design/icons/</code>. Сводный лист — <code>sheet.svg</code>.</p>
<div class="bar">
  <input type="search" id="q" placeholder="фильтр: имя, группа, заголовок…">
  <span class="hint">Наведите на карточку, чтобы скопировать исходный SVG.</span>
</div>
<div class="grid" id="grid">
${cards}
</div>
<script>
  const grid = document.getElementById('grid')
  const q = document.getElementById('q')
  q.addEventListener('input', () => {
    const v = q.value.trim().toLowerCase()
    for (const card of grid.children) {
      card.style.display = !v || card.dataset.name.toLowerCase().includes(v) ? '' : 'none'
    }
  })
  grid.addEventListener('click', async (e) => {
    const btn = e.target.closest('button[data-copy]')
    if (!btn) return
    await navigator.clipboard.writeText(decodeURIComponent(btn.dataset.copy))
    const old = btn.textContent
    btn.textContent = 'copied'
    setTimeout(() => { btn.textContent = old }, 1200)
  })
</script>
</body>
</html>
`
fs.writeFileSync(path.join(OUT, 'index.html'), html)

// ─── README ─────────────────────────────────────────────────────────────────

const rows = icons
  .map((i) => `| \`${i.group}/${i.slug}.svg\` | ${i.title} | ${i.kind} | \`${i.source}\` |`)
  .join('\n')

const readme = `# Элементы редактора карты в SVG

Выгрузка глифов YaMapper и Народной карты для работы в Figma.
Сгенерировано из исходников репозитория; \`currentColor\` в файлах сохранён —
в Figma он открывается чёрным и остаётся перекрашиваемым вектором.

- \`index.html\` — превью с фильтром и копированием исходного SVG.
- \`sheet.svg\` — сводный лист всех глифов с подписями: импортируется в Figma одним объектом.

| Файл | Название | Роль | Источник |
|---|---|---|---|
${rows}

## Группы

- \`app/\` — наши элементы: кнопки тулбара и панели, глифы списков.
- \`nmaps/\` — нативные глифы редактора, воспроизведённые в коде дословно
  (закрытие, статусы правок, модератор, удаление, обновление). Цветные —
  потому что цвет зашит в самом редакторе.
- \`notes/kinds/\` — вид заметки в строке списка (точка, линия, полигон, квадрат, круг).
- \`notes/builtin/\` — ${BUILTIN_ICONS.length} встроенных иконок заметок (lucide, ISC), viewBox 24×24.
- \`map/\` — значки, которые рисует карта: маркер точки, кластеры, тайлы штриховки.

## Как импортировать в Figma

1. Перетащите \`sheet.svg\` в файл — получите один фрейм со всеми глифами и подписями.
2. Либо перетащите нужные \`.svg\` из папок — каждый станет отдельным вектором
   с сохранёнными размерами.
3. Для цветных нативных иконок (\`nmaps/commit-*\`) заливки уже заданы;
   для контурных — цвет задаётся обводкой, \`currentColor\` = чёрный.

## Как пересобрать

Иконки — статика, выгруженная из исходников, а не отдельный источник правды.
После изменения глифа в коде:

\`\`\`bash
pnpm design:icons
\`\`\`

Скрипт \`scripts/export_design_icons.mjs\` заново читает инлайн-SVG из \`lib/\` и
\`components/\` и перезаписывает эту папку целиком.
`
fs.writeFileSync(path.join(OUT, 'README.md'), readme)

console.log(`готово: ${icons.length} svg → ${OUT}`)
console.log(groups.map((g) => `${g}: ${icons.filter((i) => i.group === g).length}`).join('\n'))
