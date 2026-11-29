import { readFileSync } from 'node:fs'
import { defineConfig } from 'vitepress'

// Год в подвале вычисляется при сборке, а не вписывается руками: статический
// сайт не знает даты просмотра, поэтому «актуальный» здесь означает «год
// публикации» и обновляется с каждым `pnpm docs:build` / `pnpm docs:publish`.
const currentYear = new Date().getFullYear()

/**
 * Номер текущей версии — из `package.json` расширения, а не из копии в
 * `versions.md`: расширение и сайт обязаны показывать один номер. Отсюда
 * `{{ appVersion }}` в markdown подставляется при сборке сайта.
 */
const appVersion = (
  JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8')) as {
    version: string
  }
).version

/**
 * Токен версии в markdown. Подстановка идёт на уровне markdown-it, а не Vue:
 * `{{ }}` — синтаксис шаблона Vue, и если правило не сработает, сборка упадёт
 * с ошибкой выражения, а не отдаст страницу с пустым местом.
 */
const VERSION_TOKEN = '{{ appVersion }}'

type MarkdownTextToken = { type: string; content: string }
type MarkdownInlineToken = { type: string; children?: MarkdownTextToken[] | null }
type MarkdownState = { tokens: MarkdownInlineToken[] }
type MarkdownRenderer = {
  core: {
    ruler: {
      after: (after: string, name: string, rule: (state: MarkdownState) => void) => void
    }
  }
}

/** Подставляет версию в текстовые узлы markdown, не трогая блоки кода. */
const injectAppVersion = (md: MarkdownRenderer): void => {
  md.core.ruler.after('inline', 'yamapper-app-version', (state) => {
    for (const token of state.tokens) {
      if (token.type !== 'inline' || !token.children) {
        continue
      }
      for (const child of token.children) {
        if (child.type === 'text' && child.content.includes(VERSION_TOKEN)) {
          child.content = child.content.split(VERSION_TOKEN).join(appVersion)
        }
      }
    }
  })
}

// Сайт справки. Хостится на GitHub Pages как project page:
// https://<user>.github.io/yamapper/ — отсюда base.
export default defineConfig({
  lang: 'ru-RU',
  title: 'YaMapper',
  description: 'Быстрая загрузка данных и удобные инструменты для Реактора НЯК',
  base: '/yamapper/',

  // Страницы сайта лежат в `pages/`, а `.vitepress` — рядом с ней, а не внутри:
  // srcDir делает `pages` корнем контента, поэтому URL не меняются
  // (`/guide/faq`, `/feedback` и т. д.), а статика (`public/`) по-прежнему
  // ищется рядом со страницами — внутри `pages/`.
  srcDir: 'pages',

  cleanUrls: true,
  lastUpdated: true,

  // `{{ appVersion }}` в markdown заменяется на номер версии из `package.json`
  // расширения при сборке сайта.
  markdown: {
    config: injectAppVersion,
  },

  head: [
    ['link', { rel: 'icon', href: '/yamapper/favicon.png' }],
    ['meta', { name: 'theme-color', content: '#1b1b20' }],
  ],

  themeConfig: {
    // Правая колонка «Содержание» не нужна: разделы свёрнуты в аккордеоны,
    // оглавление всё равно пустое, а 16rem ширины отнимало у текста.
    aside: false,

    // Ссылок в шапке нет намеренно: разделы открываются из сайдбара, который
    // виден на каждой странице. В шапке остаются название с логотипом слева и
    // поиск, переключатель темы и GitHub справа.
    logo: { src: '/logo.png', alt: 'YaMapper' },

    // Один список на весь сайт, а не объект по префиксам путей: справка
    // читается как единая книга, и меню не должно исчезать на главной,
    // на странице версий или на форме предложения.
    sidebar: [
      {
        // Разделы повторяют вкладки попапа настроек: пользователь ищет
        // справку по тому же слову, что видит в интерфейсе.
        text: 'Разделы настроек',
        items: [
          { text: 'Редактор', link: '/guide/editor/' },
          { text: 'Модерация', link: '/guide/moderation/' },
          { text: 'Стиль', link: '/guide/style/' },
        ],
      },
      {
        text: 'Помощь',
        items: [
          { text: 'ЧаВо', link: '/guide/faq' },
          { text: 'Поддержка', link: '/guide/support' },
          { text: 'Приватность', link: '/guide/privacy' },
        ],
      },
      {
        text: 'Проект',
        items: [
          { text: 'Версии', link: '/versions' },
          { text: 'Предложить улучшение', link: '/feedback' },
        ],
      },
    ],

    outline: { level: [2, 3], label: 'Содержание' },

    // Ссылка «Редактировать эту страницу» в подвале документа намеренно не
    // настроена: без ключа `editLink` VitePress её не рендерит вовсе (тип
    // допускает только объект, поэтому `false` не используем). Чтобы вернуть
    // ссылку, достаточно снова задать pattern и text.

    // Переходы «Назад / Вперёд» в подвале документа отключены: разделы
    // открываются из сайдбара, и дублировать его внизу страницы незачем.
    docFooter: { prev: false, next: false },

    lastUpdated: {
      text: 'Обновлено',
      formatOptions: { dateStyle: 'long', timeStyle: 'short' },
    },

    darkModeSwitchLabel: 'Тема',
    returnToTopLabel: 'Наверх',
    sidebarMenuLabel: 'Меню',

    search: {
      provider: 'local',
      options: {
        translations: {
          button: { buttonText: 'Поиск', buttonAriaLabel: 'Поиск' },
          modal: {
            noResultsText: 'Ничего не найдено для',
            resetButtonTitle: 'Сбросить',
            footer: {
              selectText: 'выбрать',
              navigateText: 'перейти',
              closeText: 'закрыть',
            },
          },
        },
      },
    },

    socialLinks: [{ icon: 'github', link: 'https://github.com/vibecodinguser/yamapper' }],

    footer: {
      message: `YaMapper ${currentYear}`,
    },
  },
})
