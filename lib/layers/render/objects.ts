/**
 * Построение описаний объектов ymaps для локального векторного слоя.
 *
 * Здесь нет вызовов ymaps: возвращаются простые описания, которые адаптер
 * превращает в `Placemark`/`Polyline`/`Polygon`. Исходные вершины не
 * упрощаются и не разбиваются.
 */

import type { LayerGeometry, LocalLayer } from '@/lib/layers/model'

export type LayerRenderObject = {
  kind: 'point' | 'line' | 'polygon'
  coordinates: unknown
  properties: Record<string, unknown>
  options: Record<string, unknown>
}

const transparentPixel =
  'data:image/svg+xml;charset=utf-8,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 width=%221%22 height=%221%22/%3E'

export const buildPointIconHref = (color: string, size = 16): string => {
  const radius = size / 2 - 2
  const svg = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">`,
    `<circle cx="${size / 2}" cy="${size / 2}" r="${radius + 1.5}" fill="#ffffff" fill-opacity="0.9"/>`,
    `<circle cx="${size / 2}" cy="${size / 2}" r="${radius}" fill="${color}"/>`,
    '</svg>',
  ].join('')
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
}

export const buildLayerRenderObjects = (
  layer: LocalLayer,
  geometry: LayerGeometry,
): LayerRenderObject[] => {
  const objects: LayerRenderObject[] = []
  const iconHref = buildPointIconHref(layer.style.color)
  const baseOptions = {
    interactive: false,
    hasBalloon: false,
    hasHint: false,
  }

  for (const point of geometry.points) {
    objects.push({
      kind: 'point',
      coordinates: [point.coords[0], point.coords[1]],
      properties: point.name ? { name: point.name } : {},
      options: {
        ...baseOptions,
        iconLayout: 'default#image',
        iconImageHref: iconHref || transparentPixel,
        iconImageSize: [16, 16],
        iconImageOffset: [-8, -8],
        opacity: layer.opacity,
      },
    })
  }

  for (const path of geometry.paths) {
    if (path.coords.length < 2) continue
    if (path.closed) {
      objects.push({
        kind: 'polygon',
        coordinates: [path.coords],
        properties: {},
        options: {
          ...baseOptions,
          stroke: true,
          strokeColor: layer.style.color,
          strokeWidth: layer.style.strokeWidth,
          strokeOpacity: layer.opacity,
          fill: true,
          fillColor: layer.style.color,
          fillOpacity: layer.style.fillOpacity * layer.opacity,
        },
      })
      continue
    }
    objects.push({
      kind: 'line',
      coordinates: path.coords,
      properties: {},
      options: {
        ...baseOptions,
        stroke: true,
        strokeColor: layer.style.color,
        strokeWidth: layer.style.strokeWidth,
        strokeOpacity: layer.opacity,
      },
    })
  }

  return objects
}
