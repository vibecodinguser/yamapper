declare module 'shpjs' {
  import type { FeatureCollection } from 'geojson'

  function shp(input: ArrayBuffer | string): Promise<FeatureCollection | FeatureCollection[]>
  export default shp
}

declare module '*.svg' {
  const src: string
  export default src
}

declare module '*.svg?raw' {
  const content: string
  export default content
}

declare module '*.css?inline' {
  const content: string
  export default content
}

declare module 'topojson-client' {
  import type { Feature, FeatureCollection } from 'geojson'
  import type { Topology } from 'topojson-specification'

  type TopoJsonObject = Topology['objects'][string]

  export function feature(topology: Topology, object: TopoJsonObject): Feature | FeatureCollection
}

interface ImportMetaEnv {
  /** Команда WXT: `serve` в dev-режиме, `build` в релизной сборке. */
  readonly COMMAND?: 'build' | 'serve'
  readonly BROWSER?: 'chrome' | 'firefox' | 'safari' | 'edge'
  readonly YANDEX_REDIRECT_URI?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
