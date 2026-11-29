<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'

type AreaId = 'editor' | 'moderation' | 'style' | 'other'

const ISSUE_URL = 'https://github.com/vibecodinguser/yamapper/issues/new'
const DRAFT_KEY = 'yamapper-feature-request-draft'

const areas: ReadonlyArray<{ id: AreaId; label: string }> = [
  { id: 'editor', label: 'Редактор' },
  { id: 'moderation', label: 'Модерация' },
  { id: 'style', label: 'Стиль' },
  { id: 'other', label: 'Другое / не знаю' },
]

const title = ref('')
const area = ref<AreaId>('editor')
const problem = ref('')
const proposal = ref('')
const contact = ref('')
const status = ref('')

const areaLabel = computed(() => areas.find((item) => item.id === area.value)?.label ?? 'Другое')

const isValid = computed(() => title.value.trim().length >= 3 && problem.value.trim().length >= 10)

const issueBody = computed(() =>
  [
    '### Раздел',
    areaLabel.value,
    '',
    '### Что неудобно или чего не хватает',
    problem.value.trim() || '—',
    '',
    '### Как должно работать',
    proposal.value.trim() || '—',
    '',
    '### Контакт для связи',
    contact.value.trim() || 'не указан',
    '',
    '---',
    'Отправлено со страницы справки: https://vibecodinguser.github.io/yamapper/feedback',
  ].join('\n'),
)

const issueHref = computed(() => {
  const params = new URLSearchParams({
    title: `[${areaLabel.value}] ${title.value.trim() || 'Предложение улучшения'}`,
    body: issueBody.value,
    labels: 'enhancement',
  })
  return `${ISSUE_URL}?${params.toString()}`
})

const canSubmit = computed(() => isValid.value)

/**
 * Ссылка на задачу всегда настоящая: без `href` якорь перестаёт быть
 * фокусируемым и выпадает из порядка табуляции. Незаполненную форму
 * останавливаем на клике и объясняем причину.
 */
const onIssueClick = (event: MouseEvent): void => {
  if (canSubmit.value) return
  event.preventDefault()
  status.value = 'Заполните название (от 3 символов) и описание проблемы (от 10 символов).'
}

const saveDraft = (): void => {
  try {
    localStorage.setItem(
      DRAFT_KEY,
      JSON.stringify({
        title: title.value,
        area: area.value,
        problem: problem.value,
        proposal: proposal.value,
        contact: contact.value,
      }),
    )
  } catch {
    // Приватный режим браузера может запрещать localStorage — форма работает и без черновика.
  }
}

const clearDraft = (): void => {
  try {
    localStorage.removeItem(DRAFT_KEY)
  } catch {
    // См. saveDraft.
  }
}

onMounted(() => {
  try {
    const raw = localStorage.getItem(DRAFT_KEY)
    if (!raw) return
    const draft = JSON.parse(raw) as Partial<Record<string, string>>
    title.value = draft.title ?? ''
    problem.value = draft.problem ?? ''
    proposal.value = draft.proposal ?? ''
    contact.value = draft.contact ?? ''
    const savedArea = areas.find((item) => item.id === draft.area)
    if (savedArea) area.value = savedArea.id
    status.value = 'Черновик восстановлен из этого браузера.'
  } catch {
    // Повреждённый черновик просто игнорируем.
  }
})

watch([title, area, problem, proposal, contact], saveDraft)

const resetForm = (): void => {
  title.value = ''
  area.value = 'editor'
  problem.value = ''
  proposal.value = ''
  contact.value = ''
  clearDraft()
  status.value = 'Форма очищена.'
}
</script>

<template>
  <form class="fr-form" novalidate @submit.prevent>
    <label class="fr-field">
      <span class="fr-label">Название <span class="fr-required">*</span></span>
      <input
        v-model="title"
        class="fr-input"
        type="text"
        maxlength="120"
        placeholder="Например: показывать площадь полигона в заметке"
        required
      />
    </label>

    <label class="fr-field">
      <span class="fr-label">Раздел</span>
      <select v-model="area" class="fr-input">
        <option v-for="item in areas" :key="item.id" :value="item.id">{{ item.label }}</option>
      </select>
    </label>

    <label class="fr-field">
      <span class="fr-label">Что неудобно или чего не хватает <span class="fr-required">*</span></span>
      <textarea
        v-model="problem"
        class="fr-input fr-textarea"
        rows="4"
        placeholder="Опишите ситуацию: что вы делали, что ожидали и что получилось."
        required
      />
    </label>

    <label class="fr-field">
      <span class="fr-label">Как должно работать</span>
      <textarea
        v-model="proposal"
        class="fr-input fr-textarea"
        rows="4"
        placeholder="Опишите желаемое поведение. Можно приложить ссылку на скриншот или файл."
      />
    </label>

    <label class="fr-field">
      <span class="fr-label">Контакт для связи</span>
      <input
        v-model="contact"
        class="fr-input"
        type="text"
        placeholder="GitHub-логин или другой способ связи — необязательно"
      />
    </label>

    <div class="fr-actions">
      <a
        class="fr-button fr-button--primary"
        :class="{ 'fr-button--disabled': !canSubmit }"
        :href="issueHref"
        target="_blank"
        rel="noopener noreferrer"
        :aria-disabled="!canSubmit"
        @click="onIssueClick"
      >
        Отправить
      </a>
      <button type="button" class="fr-button fr-button--ghost" @click="resetForm">
        Очистить
      </button>
    </div>

    <p class="fr-status" role="status" aria-live="polite">{{ status }}</p>
  </form>
</template>

<style scoped>
.fr-form {
  display: flex;
  flex-direction: column;
  gap: 18px;
  max-width: 640px;
  margin-top: 20px;
}

.fr-field {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.fr-label {
  font-size: 14px;
  font-weight: 600;
  color: var(--vp-c-text-1);
}

.fr-required {
  color: var(--vp-c-danger-1, #d5393e);
}

.fr-input {
  width: 100%;
  padding: 9px 12px;
  border: 1px solid var(--vp-c-divider);
  border-radius: 6px;
  background: var(--vp-c-bg);
  color: var(--vp-c-text-1);
  font-family: inherit;
  font-size: 15px;
  line-height: 1.5;
}

.fr-input:focus-visible {
  outline: 2px solid var(--vp-c-brand-1);
  outline-offset: 1px;
  border-color: var(--vp-c-brand-1);
}

.fr-textarea {
  resize: vertical;
  min-height: 96px;
}

.fr-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  align-items: center;
}

.fr-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 8px 16px;
  border: 1px solid var(--vp-c-divider);
  border-radius: 6px;
  background: var(--vp-c-bg-soft);
  color: var(--vp-c-text-1);
  font-family: inherit;
  font-size: 14px;
  font-weight: 500;
  text-decoration: none;
  cursor: pointer;
  transition: border-color 0.2s, background-color 0.2s;
}

.fr-button:hover {
  border-color: var(--vp-c-brand-1);
}

.fr-button--primary {
  border-color: var(--vp-c-brand-1);
  background: var(--vp-c-brand-1);
  color: var(--vp-c-bg);
}

.fr-button--primary:hover {
  background: var(--vp-c-brand-2, var(--vp-c-brand-1));
}

.fr-button--disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.fr-button--ghost {
  background: transparent;
  border-color: transparent;
  color: var(--vp-c-text-3);
}

.fr-status {
  min-height: 20px;
  margin: 0;
  font-size: 13px;
  color: var(--vp-c-text-2);
}
</style>
