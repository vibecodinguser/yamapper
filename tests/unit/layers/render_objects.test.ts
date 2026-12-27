import { describe, expect, it } from 'vitest'
import type { LayerGeometry, LocalLayer } from '@/lib/layers/model'
import { buildLayerRenderObjects, buildPointIconHref } from '@/lib/layers/render/objects'

const layer: LocalLayer = {
  id: 'local-1',
  kind: 'local',
  name: 'Слой',
  visible: true,
  opacity: 0.5,
  style: { color: '#ff0000', strokeWidth: 4, fillOpacity: 0.2 },
  sourceFileName: 'file.geojson',
  featureCount: 4,
  createdAt: 1,
}

const geometry: LayerGeometry = {
  points: [{ id: 'p1', coords: [37.5, 55.7], name: 'Точка' }],
  paths: [
    {
      id: 'line',
      coords: [
        [37.5, 55.7],
        [37.6, 55.8],
      ],
      closed: false,
    },
    {
      id: 'polygon',
      coords: [
        [37.5, 55.7],
        [37.6, 55.7],
        [37.6, 55.8],
        [37.5, 55.7],
      ],
      closed: true,
    },
    {
      id: 'too-short',
      coords: [[37.5, 55.7]],
      closed: false,
    },
  ],
}

describe('buildLayerRenderObjects', () => {
  it('строит точку, линию и полигон без упрощения координат', () => {
    const objects = buildLayerRenderObjects(layer, geometry)
    expect(objects.map((object) => object.kind)).toEqual(['point', 'line', 'polygon'])

    const point = objects[0]
    expect(point?.coordinates).toEqual([37.5, 55.7])
    expect(point?.properties).toEqual({ name: 'Точка' })
    expect(point?.options).toMatchObject({
      interactive: false,
      hasBalloon: false,
      hasHint: false,
      opacity: 0.5,
    })

    const line = objects[1]
    expect(line?.coordinates).toEqual([
      [37.5, 55.7],
      [37.6, 55.8],
    ])
    expect(line?.options).toMatchObject({
      stroke: true,
      strokeColor: '#ff0000',
      strokeWidth: 4,
      strokeOpacity: 0.5,
    })

    const polygon = objects[2]
    expect(polygon?.coordinates).toEqual([
      [
        [37.5, 55.7],
        [37.6, 55.7],
        [37.6, 55.8],
        [37.5, 55.7],
      ],
    ])
    expect(polygon?.options).toMatchObject({
      fill: true,
      fillColor: '#ff0000',
      fillOpacity: 0.1,
    })
  })

  it('пропускает пути короче двух вершин', () => {
    const objects = buildLayerRenderObjects(layer, {
      points: [],
      paths: [{ id: 'short', coords: [[37.5, 55.7]], closed: false }],
    })
    expect(objects).toEqual([])
  })

  it('кодирует цвет в data-URL иконки', () => {
    const href = buildPointIconHref('#ff0000')
    expect(href).toContain('data:image/svg+xml;charset=utf-8,')
    expect(decodeURIComponent(href)).toContain('fill="#ff0000"')
  })
})
