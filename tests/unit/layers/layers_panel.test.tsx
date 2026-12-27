// @vitest-environment happy-dom

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { LayersPanel } from '@/components/layers/LayersPanel'
import { LocaleProvider } from '@/hooks/useLocale'
import { resetLayerGeometryMemoryForTests } from '@/lib/layers/geometry_store'
import { getStoredLayersState } from '@/lib/layers/storage'
import { resetBrowserMocks } from '../../setup/browser_mock'

const renderPanel = () =>
  render(
    <LocaleProvider>
      <LayersPanel />
    </LocaleProvider>,
  )

describe('LayersPanel', () => {
  beforeEach(async () => {
    await resetBrowserMocks()
    resetLayerGeometryMemoryForTests()
  })

  afterEach(() => {
    cleanup()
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
})
