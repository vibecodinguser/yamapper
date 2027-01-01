<script setup lang="ts">
import { withBase } from 'vitepress'

type TreeLeaf = { text: string; anchor: string }

type TreeSection = {
  text: string
  link: string
  /** Короткое пояснение — видно на широких экранах, чтобы дерево читалось как оглавление. */
  note: string
  items: TreeLeaf[]
}

/*
 * Дерево разделов попапа настроек. Данные живут здесь, а не в index.md:
 * структура повторяется в трёх местах (главная, сайдбар, сами разделы), и
 * расхождение якорей ловится проверкой ссылок после сборки, а не глазами.
 * Якоря обязаны совпадать с `{#...}` в guide/editor, guide/moderation,
 * guide/style.
 */
const sections: TreeSection[] = [
  {
    text: 'Редактор',
    link: '/guide/editor/',
    note: 'загрузка данных и работа с геометрией',
    items: [
      { text: 'Загрузка и конвертация', anchor: 'upload' },
      { text: 'Экспорт объекта', anchor: 'export' },
      { text: 'Дата блокнота', anchor: 'notebook-date' },
      { text: 'Трассировка', anchor: 'tracing' },
      { text: 'Разрез растительности и водоёмов', anchor: 'cut' },
      { text: 'Перемещение стрелками', anchor: 'nudge' },
      { text: 'Измерение площади', anchor: 'area-measure' },
      { text: 'Раздельный вид', anchor: 'split-view' },
      { text: 'Временные слои', anchor: 'layers' },
      { text: 'Заметки', anchor: 'notes' },
      { text: 'Загрузка из НСПД', anchor: 'nspd' },
      { text: 'Внешние геосервисы', anchor: 'geo-services' },
      { text: 'Счётчик вершин', anchor: 'point-counter' },
      { text: 'Автообновление после загрузки', anchor: 'reload-after-upload' },
    ],
  },
  {
    text: 'Модерация',
    link: '/guide/moderation/',
    note: 'проверка правок и наблюдение за объектами',
    items: [
      { text: 'Фильтр истории правок', anchor: 'feeds-filter' },
      { text: 'Наблюдение за объектами', anchor: 'object-tracker' },
      { text: 'Уведомления наблюдения', anchor: 'object-tracker-notifications' },
    ],
  },
  {
    text: 'Стиль',
    link: '/guide/style/',
    note: 'оформление данных и интерфейса',
    items: [
      { text: 'Цветовые схемы для дальтонизма', anchor: 'color-scheme' },
      { text: 'Заливка выделенного объекта', anchor: 'selection-fill' },
      { text: 'Обводка контура', anchor: 'stroke-color' },
      { text: 'Тема редактора', anchor: 'native-theme' },
      { text: 'Язык редактора', anchor: 'native-locale' },
    ],
  },
]

const plural = (count: number): string => {
  const mod10 = count % 10
  const mod100 = count % 100
  if (mod10 === 1 && mod100 !== 11) return 'функция'
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return 'функции'
  return 'функций'
}

const href = (path: string): string => withBase(path)
</script>

<template>
  <nav class="settings-tree" aria-label="Разделы настроек">
    <ul class="settings-tree__sections">
      <li v-for="section in sections" :key="section.text" class="settings-tree__section">
        <a class="settings-tree__section-link" :href="href(section.link)">
          <span class="settings-tree__marker" aria-hidden="true" />
          <span class="settings-tree__section-text">{{ section.text }}</span>
          <span class="settings-tree__count"
            >{{ section.items.length }} {{ plural(section.items.length) }}</span
          >
          <span class="settings-tree__note">{{ section.note }}</span>
        </a>

        <ul class="settings-tree__items">
          <li v-for="item in section.items" :key="item.anchor" class="settings-tree__item">
            <a class="settings-tree__leaf" :href="href(`${section.link}#${item.anchor}`)">{{
              item.text
            }}</a>
          </li>
        </ul>
      </li>
    </ul>
  </nav>
</template>

<style scoped>
.settings-tree {
  margin: 20px 0 24px;
  padding: 14px 18px 16px;
  border: 1px solid var(--vp-c-divider);
  border-radius: 10px;
  background: var(--vp-c-bg-soft);
  /* Цвет линий дерева. `--vp-c-divider` в тёмной теме почти совпадает с фоном
     блока (#2e2e32 на #202127), и ветки пропадают; берём цвет второстепенного
     текста и приглушаем его — линия видна в обеих темах, но не спорит с
     текстом. */
  --tree-line: color-mix(in srgb, var(--vp-c-text-3) 55%, transparent);
}

.settings-tree__sections,
.settings-tree__items {
  margin: 0;
  padding: 0;
  list-style: none;
}

.settings-tree__section + .settings-tree__section {
  margin-top: 14px;
  padding-top: 14px;
  border-top: 1px solid var(--vp-c-divider);
}

.settings-tree__section-link {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 8px;
  font-size: 15px;
  font-weight: 600;
  color: var(--vp-c-text-1);
  text-decoration: none;
}

.settings-tree__section-link:hover .settings-tree__section-text {
  color: var(--vp-c-brand-1);
}

.settings-tree__section-link:focus-visible {
  outline: 2px solid var(--vp-c-brand-1);
  outline-offset: 2px;
  border-radius: 4px;
}

.settings-tree__marker {
  align-self: center;
  width: 7px;
  height: 7px;
  border-radius: 2px;
  background: var(--vp-c-brand-1);
  flex: none;
}

.settings-tree__count {
  padding: 0 7px;
  border: 1px solid var(--vp-c-divider);
  border-radius: 999px;
  font-size: 11px;
  font-weight: 500;
  line-height: 18px;
  color: var(--vp-c-text-3);
}

.settings-tree__note {
  margin-left: auto;
  font-size: 12px;
  font-weight: 400;
  color: var(--vp-c-text-3);
}

.settings-tree__items {
  position: relative;
  margin: 4px 0 0 3px;
  padding-left: 22px;
}

.settings-tree__item {
  position: relative;
  padding: 3px 0;
}

/* Тема добавляет отступ между пунктами списка (`.vp-doc li + li`), из-за него
   вертикальные линии дерева рвутся. В дереве отступ не нужен: строки идут
   вплотную, а линия рисуется непрерывно. */
.settings-tree__item + .settings-tree__item {
  margin-top: 0;
}

/* Горизонтальная «ветка» к пункту и вертикальная линия до следующего.
   Линии рисуются псевдоэлементами, а не символами ├─└: так дерево не зависит
   от шрифта и остаётся выровненным при любом размере текста. */
.settings-tree__item::before {
  content: '';
  position: absolute;
  top: 1.05em;
  left: -19px;
  width: 14px;
  height: 1px;
  background: var(--tree-line);
}

.settings-tree__item::after {
  content: '';
  position: absolute;
  top: 0;
  left: -19px;
  width: 1px;
  height: 1.05em;
  background: var(--tree-line);
}

/* У последнего пункта ветка заканчивается на его строке: продолжать линию
   вниз некуда. */
.settings-tree__item:not(:last-child)::after {
  height: 100%;
}

.settings-tree__leaf {
  font-size: 14px;
  color: var(--vp-c-text-2);
  text-decoration: none;
  transition: color 0.2s;
}

.settings-tree__leaf:hover {
  color: var(--vp-c-brand-1);
  text-decoration: underline;
  text-underline-offset: 2px;
}

.settings-tree__leaf:focus-visible {
  outline: 2px solid var(--vp-c-brand-1);
  outline-offset: 2px;
  border-radius: 3px;
}

@media (max-width: 640px) {
  .settings-tree {
    padding: 12px 14px;
  }

  .settings-tree__note {
    display: none;
  }
}
</style>
