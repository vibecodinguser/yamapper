/**
 * Адреса сайта справки: иконка справки в шапке попапа и блок «О версии».
 *
 * Сайт — отдельный статический проект (`docs-site/`) на GitHub Pages с `base`
 * `/yamapper/` (`docs-site/.vitepress/config.mts`). Панель живёт в iframe
 * расширения, поэтому ссылки нужны абсолютные: относительный путь увёл бы
 * внутрь `chrome-extension://`.
 *
 * `cleanUrls: true` на сайте отдаёт страницы без `.html`, отсюда `/versions`
 * и `/feedback` без расширения.
 */
export const DOCS_SITE_URL = 'https://vibecodinguser.github.io/yamapper'

/** Страница истории версий; номер текущей версии — первым блоком. */
export const VERSIONS_URL = `${DOCS_SITE_URL}/versions`

/** Форма «Предложить функцию»: собирает текст и открывает задачу на GitHub. */
export const FEEDBACK_URL = `${DOCS_SITE_URL}/feedback`
