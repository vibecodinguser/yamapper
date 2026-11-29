import type { Theme } from 'vitepress'
import DefaultTheme from 'vitepress/theme'
import { installAnchorReveal, revealAnchorAfterRouteChange } from './anchor_reveal'
import FeatureRequestForm from './components/FeatureRequestForm.vue'
import SettingsTree from './components/SettingsTree.vue'
import './custom.css'

// Пустая тема: наследуем стандартную, чтобы потом точечно добавлять стили
// под фирменный вид расширения, не копируя тему целиком.
export default {
  extends: DefaultTheme,
  enhanceApp({ app, router }) {
    // Форма «Предложить улучшение» — Vue-компонент, а не серверная форма:
    // сайт статический, текст уходит в заранее заполненную задачу GitHub.
    app.component('FeatureRequestForm', FeatureRequestForm)
    // Дерево разделов настроек: структура с якорями функций на главной.
    app.component('SettingsTree', SettingsTree)

    // Ссылка с якорем на свёрнутый раздел должна открыть его: иначе человек
    // попадает на заголовок аккордеона вместо нужного абзаца. Проверка на
    // `window` явная: при сборке `enhanceApp` вызывается и на сервере, где
    // DOM и `requestAnimationFrame` отсутствуют.
    if (typeof window !== 'undefined') {
      installAnchorReveal()
      router.onAfterRouteChange = revealAnchorAfterRouteChange
    }
  },
} satisfies Theme
