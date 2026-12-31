// @vitest-environment happy-dom

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { browser } from 'wxt/browser'
import { LayersPanel } from '@/components/layers/LayersPanel'
import { LocaleProvider } from '@/hooks/useLocale'
import { resetLayerGeometryMemoryForTests } from '@/lib/layers/geometry_store'
import { searchNspdCadastralThroughBackground } from '@/lib/layers/nspd_search_bridge'
import { getStoredLayersState } from '@/lib/layers/storage'
import { permissionsMock, resetBrowserMocks } from '../../setup/browser_mock'

vi.mock('@/lib/layers/geometry_bridge', () => ({
  listLayerGeometryInfoThroughBackground: vi.fn(async () => []),
  saveLayerGeometryThroughBackground: vi.fn(async () => 0),
  deleteLayerGeometryThroughBackground: vi.fn(async () => {}),
}))

vi.mock('@/lib/layers/nspd_search_bridge', () => ({
  searchNspdCadastralThroughBackground: vi.fn(),
}))

const renderPanel = () =>
  render(
    <LocaleProvider>
      <LayersPanel />
    </LocaleProvider>,
  )

let sendMessageSpy: ReturnType<typeof vi.spyOn>

describe('LayersPanel', () => {
  beforeEach(async () => {
    await resetBrowserMocks()
    resetLayerGeometryMemoryForTests()
    vi.mocked(searchNspdCadastralThroughBackground).mockReset()
    sendMessageSpy = vi.spyOn(browser.runtime, 'sendMessage').mockResolvedValue(undefined as never)
  })

  afterEach(() => {
    cleanup()
    sendMessageSpy.mockRestore()
  })

  it('добавляет XYZ-подложку после проверки URL', async () => {
    renderPanel()
    expect(await screen.findByText('Слои на карте')).toBeDefined()

    fireEvent.change(screen.getByLabelText('Название'), { target: { value: 'Схема' } })
    fireEvent.change(screen.getByLabelText('Шаблон URL'), {
      target: { value: 'http://tiles.example.com/{z}/{x}/{y}.png' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Добавить подложку' }))
    expect(screen.getByText('Допускаются только HTTPS-адреса')).toBeDefined()

    fireEvent.change(screen.getByLabelText('Шаблон URL'), {
      target: { value: 'https://tiles.example.com/{z}/{x}/{y}.png' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Добавить подложку' }))

    expect(await screen.findByText('Схема')).toBeDefined()
    await waitFor(async () => {
      const state = await getStoredLayersState()
      expect(state.layers).toHaveLength(1)
      expect(state.layers[0]).toMatchObject({
        kind: 'xyz',
        name: 'Схема',
        url: 'https://tiles.example.com/{z}/{x}/{y}.png',
      })
    })
  })

  it('добавляет WMS-подложку и показывает ошибку без слоя', async () => {
    renderPanel()
    expect(await screen.findByText('Слои на карте')).toBeDefined()

    fireEvent.click(screen.getByRole('button', { name: 'WMS' }))
    fireEvent.change(screen.getByLabelText('Название'), { target: { value: 'WMS слой' } })
    fireEvent.change(screen.getByLabelText('Базовый URL WMS'), {
      target: { value: 'https://wms.example.com/service' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Добавить подложку' }))
    expect(screen.getByText('Укажите слой WMS')).toBeDefined()

    fireEvent.change(screen.getByLabelText('Слой WMS'), { target: { value: 'ns:layer' } })
    fireEvent.change(screen.getByLabelText('Версия WMS'), { target: { value: '1.3.0' } })
    fireEvent.click(screen.getByRole('button', { name: 'Добавить подложку' }))

    expect(await screen.findByText('WMS слой')).toBeDefined()
    await waitFor(async () => {
      const state = await getStoredLayersState()
      expect(state.layers[0]).toMatchObject({
        kind: 'wms',
        wmsLayers: 'ns:layer',
        wmsVersion: '1.3.0',
        wmsCrs: 'EPSG:3857',
      })
    })
  })

  it('меняет видимость и удаляет слой', async () => {
    renderPanel()
    expect(await screen.findByText('Слои на карте')).toBeDefined()

    fireEvent.change(screen.getByLabelText('Название'), { target: { value: 'Схема' } })
    fireEvent.change(screen.getByLabelText('Шаблон URL'), {
      target: { value: 'https://tiles.example.com/{z}/{x}/{y}.png' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Добавить подложку' }))
    expect(await screen.findByText('Схема')).toBeDefined()

    fireEvent.click(screen.getByRole('checkbox', { name: 'Показать слой Схема' }))
    await waitFor(async () => {
      const state = await getStoredLayersState()
      expect(state.layers[0]?.visible).toBe(false)
    })

    fireEvent.click(screen.getByRole('button', { name: 'Удалить слой Схема' }))
    await waitFor(() => {
      expect(screen.queryByText('Схема')).toBeNull()
    })
    await waitFor(async () => {
      const state = await getStoredLayersState()
      expect(state.layers).toEqual([])
    })
  })

  it('применяет готовый набор НСПД с подписями участков', async () => {
    renderPanel()
    expect(await screen.findByText('Слои на карте')).toBeDefined()

    fireEvent.click(
      screen.getByRole('button', { name: 'Применить пресет НСПД ПКК: Земельные участки' }),
    )

    expect(await screen.findByText('НСПД ПКК: Земельные участки ЕГРН')).toBeDefined()
    expect(screen.getByText('НСПД ПКК: Подписи участков')).toBeDefined()
    expect(permissionsMock.request).toHaveBeenCalledWith({ origins: ['https://nspd.gov.ru/*'] })
    await waitFor(async () => {
      const state = await getStoredLayersState()
      expect(state.layers).toHaveLength(2)
      expect(state.layers[0]).toMatchObject({
        kind: 'wms',
        name: 'НСПД ПКК: Подписи участков',
        url: 'https://nspd.gov.ru/api/aeggis/v4/876367/wms',
        wmsLayers: '876367',
        wmsVersion: '1.3.0',
      })
      expect(state.layers[1]).toMatchObject({
        kind: 'wms',
        name: 'НСПД ПКК: Земельные участки ЕГРН',
        url: 'https://nspd.gov.ru/api/aeggis/v4/36048/wms',
        wmsLayers: '36048',
        wmsVersion: '1.3.0',
      })
    })
  })

  it('сохраняет и удаляет пресет', async () => {
    renderPanel()
    expect(await screen.findByText('Слои на карте')).toBeDefined()

    fireEvent.change(screen.getByLabelText('Название'), { target: { value: 'Схема' } })
    fireEvent.change(screen.getByLabelText('Шаблон URL'), {
      target: { value: 'https://tiles.example.com/{z}/{x}/{y}.png' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Добавить подложку' }))
    expect(await screen.findByText('Схема')).toBeDefined()

    fireEvent.change(screen.getByLabelText('Название пресета'), {
      target: { value: 'Рабочий набор' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить пресет' }))

    expect(await screen.findByText('Рабочий набор')).toBeDefined()
    expect(screen.getByText('Слоёв: 1')).toBeDefined()
    expect(screen.getByText('Пресет сохранён')).toBeDefined()

    fireEvent.click(screen.getByRole('button', { name: 'Удалить пресет Рабочий набор' }))
    await waitFor(() => {
      expect(screen.queryByText('Рабочий набор')).toBeNull()
    })
  })

  it('отклоняет некорректный кадастровый номер без запроса разрешения', async () => {
    renderPanel()
    expect(await screen.findByText('Слои на карте')).toBeDefined()

    fireEvent.change(screen.getByLabelText('Кадастровый номер'), {
      target: { value: 'Тверская улица' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Найти' }))

    expect(screen.getByText('Укажите кадастровый номер, например 77:01:0001076:2948')).toBeDefined()
    expect(permissionsMock.request).not.toHaveBeenCalled()
    expect(searchNspdCadastralThroughBackground).not.toHaveBeenCalled()
  })

  it('находит кадастровый объект, добавляет отключаемый слой и центрирует карту', async () => {
    vi.mocked(searchNspdCadastralThroughBackground).mockResolvedValue({
      ok: true,
      result: {
        cadNumber: '77:01:0001076:2948',
        address: 'Москва, Тверская ул',
        categoryName: 'Земельные участки ЕГРН',
        geometry: {
          points: [],
          paths: [
            {
              id: 'path-0',
              closed: true,
              coords: [
                [37.6, 55.75],
                [37.61, 55.75],
                [37.61, 55.76],
                [37.6, 55.75],
              ],
            },
          ],
        },
        featureCount: 1,
        bbox: [37.6, 55.75, 37.61, 55.76],
        center: [37.605, 55.755],
      },
    })

    renderPanel()
    expect(await screen.findByText('Слои на карте')).toBeDefined()

    fireEvent.change(screen.getByLabelText('Кадастровый номер'), {
      target: { value: '77 01 0001076 2948' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Найти' }))

    expect(await screen.findByText('Кадастр: 77:01:0001076:2948')).toBeDefined()
    expect(permissionsMock.request).toHaveBeenCalledWith({ origins: ['https://nspd.gov.ru/*'] })
    expect(searchNspdCadastralThroughBackground).toHaveBeenCalledWith('77:01:0001076:2948')
    await waitFor(() => {
      expect(browser.runtime.sendMessage).toHaveBeenCalledWith({
        action: 'centerMap',
        latitude: 55.755,
        longitude: 37.605,
        bbox: [37.6, 55.75, 37.61, 55.76],
      })
    })
    await waitFor(async () => {
      const state = await getStoredLayersState()
      expect(state.layers).toHaveLength(1)
      expect(state.layers[0]).toMatchObject({
        kind: 'local',
        name: 'Кадастр: 77:01:0001076:2948',
        sourceFileName: '77:01:0001076:2948',
        featureCount: 1,
        visible: true,
      })
    })

    fireEvent.click(
      screen.getByRole('checkbox', { name: 'Показать слой Кадастр: 77:01:0001076:2948' }),
    )
    await waitFor(async () => {
      const state = await getStoredLayersState()
      expect(state.layers[0]?.visible).toBe(false)
    })
  })

  it('сообщает, когда объект в НСПД не найден или нет разрешения', async () => {
    vi.mocked(searchNspdCadastralThroughBackground).mockResolvedValueOnce({
      ok: false,
      error: 'NOT_FOUND',
    })
    renderPanel()
    expect(await screen.findByText('Слои на карте')).toBeDefined()

    fireEvent.change(screen.getByLabelText('Кадастровый номер'), {
      target: { value: '77:01:0001076:2948' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Найти' }))
    expect(await screen.findByText('Объект с таким кадастровым номером не найден')).toBeDefined()

    permissionsMock.revoke('https://nspd.gov.ru/*')
    vi.mocked(searchNspdCadastralThroughBackground).mockResolvedValueOnce({
      ok: false,
      error: 'PERMISSION_REQUIRED',
    })
    fireEvent.click(screen.getByRole('button', { name: 'Найти' }))
    expect(
      await screen.findByText(
        'Для поиска в НСПД нужен доступ к nspd.gov.ru. Разрешите его в запросе браузера.',
      ),
    ).toBeDefined()
  })
})
