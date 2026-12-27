// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest'
import {
  extractCardAuthor,
  extractCardCategory,
  extractCardMetadata,
  extractCardObject,
  isAuthorMine,
  readCurrentUserIdentity,
} from '@/lib/feeds_filter/card_metadata'
import { FEED_UNKNOWN_KEY } from '@/lib/feeds_filter/core'

const buildCard = (html: string, className = 'nk-event-view'): HTMLElement => {
  const card = document.createElement('div')
  card.className = className
  card.innerHTML = html
  document.body.appendChild(card)
  return card
}

describe('card_metadata: разбор карточки ленты', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  it('извлекает автора по ссылке на профиль и имени', () => {
    const card = buildCard(`
      <div class="nk-event-view__user">
        <a class="nk-user-link-view" href="https://n.maps.yandex.ru/users/public-42">
          <span class="nk-user-name-view">
            <span class="nk-user-name-view__name">  Иван   Петров </span>
          </span>
        </a>
      </div>
    `)

    const author = extractCardAuthor(card)
    expect(author.key).toBe('id:public-42')
    expect(author.publicId).toBe('public-42')
    expect(author.label).toBe('Иван Петров')
    expect(author.normalizedName).toBe('иван петров')
  })

  it('распознаёт автора без id по имени', () => {
    const card = buildCard(`
      <div class="nk-event-view__user">
        <span class="nk-user-name-view__name">Мария</span>
      </div>
    `)

    const author = extractCardAuthor(card)
    expect(author.key).toBe('name:мария')
    expect(author.publicId).toBe('')
    expect(author.label).toBe('Мария')
  })

  it('не ломается на авторе без имени и возвращает unknown', () => {
    const card = buildCard('<div class="nk-event-view__title">Объект</div>')

    const author = extractCardAuthor(card)
    expect(author.key).toBe(FEED_UNKNOWN_KEY)
    expect(author.label).toBe('')
    expect(author.publicId).toBe('')
  })

  it('использует id автора как подпись, если имени нет', () => {
    const card = buildCard(`
      <div class="nk-event-view__user" data-public-id="u-7"></div>
    `)

    const author = extractCardAuthor(card)
    expect(author.key).toBe('id:u-7')
    expect(author.label).toBe('u-7')
  })

  it('извлекает категорию из класса иконки и пропускает иконки статуса', () => {
    const card = buildCard(`
      <span class="nk-icon nk-commit-state-view nk-icon_id_commit-approved"></span>
      <span class="nk-icon nk-icon_id_moderator"></span>
      <span class="nk-geoobject-icon nk-geoobject-icon_id_category-poi-food"></span>
    `)

    const category = extractCardCategory(card)
    expect(category.key).toBe('category-poi-food')
    expect(category.label).toBe('POI')
  })

  it('не принимает placeholder за категорию', () => {
    const card = buildCard(`
      <span class="nk-geoobject-icon nk-geoobject-icon_id_placeholder"></span>
    `)

    expect(extractCardCategory(card).key).toBe(FEED_UNKNOWN_KEY)
  })

  it('извлекает скрытую категорию из data-атрибута и резервную-подпись', () => {
    const card = buildCard(`
      <div data-category-id="urban-roadnet"></div>
    `)

    const category = extractCardCategory(card)
    expect(category.key).toBe('urban-roadnet')
    expect(category.label).toBe('Городские дороги')
  })

  it('берёт подпись категории из DOM, если она есть', () => {
    const card = buildCard(`
      <span data-category-id="custom-cat"></span>
      <span class="nk-event-view__category">Особая категория</span>
    `)

    const category = extractCardCategory(card)
    expect(category.key).toBe('custom-cat')
    expect(category.label).toBe('Особая категория')
  })

  it('извлекает id и название объекта из карточки', () => {
    const card = buildCard(`
      <div class="nk-event-view__title">
        <a class="nk-link" href="https://n.maps.yandex.ru/#!/objects/987?l=map">
          <span class="nk-geoobject-preview-opener-view" data-id="987">Дом на Ленина, 5</span>
        </a>
      </div>
    `)

    expect(extractCardObject(card)).toEqual({
      objectId: '987',
      objectTitle: 'Дом на Ленина, 5',
    })
  })

  it('достаёт id объекта из ссылки, если data-id нет', () => {
    const card = buildCard(`
      <div class="nk-event-view__title">
        <a href="https://n.maps.yandex.ru/#!/objects/555">Парк</a>
      </div>
    `)

    const object = extractCardObject(card)
    expect(object.objectId).toBe('555')
    expect(object.objectTitle).toBe('Парк')
  })

  it('возвращает пустые id и название, если их нет в карточке', () => {
    const card = buildCard('<div>Без разметки</div>')

    expect(extractCardObject(card)).toEqual({ objectId: '', objectTitle: '' })
  })

  it('собирает метаданные карточки целиком и не падает на пустой карточке', () => {
    const emptyCard = buildCard('')
    expect(extractCardMetadata(emptyCard)).toEqual({
      author: { key: FEED_UNKNOWN_KEY, label: '', publicId: '', normalizedName: '' },
      category: { key: FEED_UNKNOWN_KEY, label: '' },
      objectId: '',
      objectTitle: '',
    })
  })

  it('находит текущего пользователя вне карточек ленты', () => {
    document.body.innerHTML = `
      <div class="nk-user-bar-view">
        <a href="https://n.maps.yandex.ru/users/me-1" class="nk-user-link-view">
          <span class="nk-user-name-view">
            <span class="nk-user-name-view__name">Я</span>
          </span>
        </a>
      </div>
      <div class="nk-user-events-view">
        <div class="nk-event-view">
          <div class="nk-event-view__user">
            <a href="/users/other" class="nk-user-link-view">
              <span class="nk-user-name-view__name">Другой автор</span>
            </a>
          </div>
        </div>
      </div>
    `

    const identity = readCurrentUserIdentity(document)
    expect(identity).toEqual({
      key: 'id:me-1',
      publicId: 'me-1',
      normalizedName: 'я',
    })
  })

  it('игнорирует имя автора внутри карточки, если профиля нет', () => {
    document.body.innerHTML = `
      <div class="nk-event-view">
        <div class="nk-event-view__user">
          <span class="nk-user-name-view__name">Автор</span>
        </div>
      </div>
    `

    expect(readCurrentUserIdentity(document)).toBeNull()
  })

  it('определяет свои правки по publicId и по имени, если id нет', () => {
    const mineById = { key: 'id:me-1', label: 'Я', publicId: 'me-1', normalizedName: 'я' }
    const mineByName = { key: 'name:я', label: 'Я', publicId: '', normalizedName: 'я' }
    const other = { key: 'id:other', label: 'Я', publicId: 'other', normalizedName: 'я' }
    const unknown = { key: FEED_UNKNOWN_KEY, label: '', publicId: '', normalizedName: '' }

    const currentUser = { key: 'id:me-1', publicId: 'me-1', normalizedName: 'я' }
    expect(isAuthorMine(mineById, currentUser)).toBe(true)
    expect(isAuthorMine(other, currentUser)).toBe(false)
    expect(isAuthorMine(unknown, currentUser)).toBe(false)
    expect(isAuthorMine(mineById, null)).toBe(false)

    const currentByName = { key: 'name:я', publicId: '', normalizedName: 'я' }
    expect(isAuthorMine(mineByName, currentByName)).toBe(true)
    expect(isAuthorMine(unknown, currentByName)).toBe(false)
  })
})
