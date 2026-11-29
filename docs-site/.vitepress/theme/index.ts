import type { Theme } from 'vitepress'
import DefaultTheme from 'vitepress/theme'
import FeatureRequestForm from './components/FeatureRequestForm.vue'
import SettingsTree from './components/SettingsTree.vue'
import './custom.css'

// Пустая тема: наследуем стандартную, чтобы потом точечно добавлять стили
// под фирменный вид расширения, не копируя тему целиком.
export default {
  extends: DefaultTheme,
  enhanceApp({ app }) {
    // Форма «Предложить улучшение» — Vue-компонент, а не серверная форма:
    // сайт статический, текст уходит в заранее заполненную задачу GitHub.
    app.component('FeatureRequestForm', FeatureRequestForm)
    // Дерево разделов настроек: структура с якорями функций на главной.
    app.component('SettingsTree', SettingsTree)
  },
} satisfies Theme
