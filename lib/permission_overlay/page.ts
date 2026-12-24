/**
 * Прозрачная страница-приёмник клика над кнопкой тулбара.
 *
 * Она существует ради одного: получить жест пользователя там, где его можно
 * потратить на `permissions.request`. Клик приходит сюда, а не в кнопку
 * тулбара, поэтому диалог браузера открывается сразу по нажатию кнопки.
 */
export type PermissionOverlayPageMessages = {
  ready: string
  clicked: string
  hover: string
  granted: string
  denied: string
}

export type PermissionOverlayPageConfig = {
  targetId: string
  messages: PermissionOverlayPageMessages
  requestPermission: () => Promise<boolean>
}

export const mountPermissionOverlayPage = (config: PermissionOverlayPageConfig): void => {
  const postToParent = (action: string, payload: Record<string, unknown> = {}): void => {
    window.parent.postMessage({ action, ...payload }, '*')
  }

  // Первое, что делает страница: говорит контент-скрипту, что она жива. Без
  // этого сообщения невидимый оверлей считался бы битым и был бы снят.
  postToParent(config.messages.ready)

  const target = document.createElement('button')
  target.type = 'button'
  target.id = config.targetId
  // Оверлей не должен попадать в порядок табуляции: нативная кнопка остаётся
  // единственным элементом управления, доступным с клавиатуры.
  target.tabIndex = -1
  target.setAttribute('aria-hidden', 'true')
  document.body.appendChild(target)

  target.addEventListener('mouseenter', () => {
    postToParent(config.messages.hover, { hovered: true })
  })

  target.addEventListener('mouseleave', () => {
    postToParent(config.messages.hover, { hovered: false })
  })

  target.addEventListener('click', () => {
    // Отметка о клике уходит сразу: ответ на диалог приходит в контент-скрипт
    // двумя путями, и действие должно выполниться ровно по клику пользователя,
    // а не просто при выдаче разрешения из настроек.
    postToParent(config.messages.clicked)
    void (async () => {
      // Запрос идёт прямо в обработчике клика: вне жеста браузер отклоняет
      // `permissions.request` без диалога.
      const granted = await config.requestPermission()
      postToParent(granted ? config.messages.granted : config.messages.denied)
    })()
  })
}
