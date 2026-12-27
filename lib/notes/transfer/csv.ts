/** Разбор CSV без зависимостей: кавычки, переносы строк и выбор разделителя. */

const DELIMITERS = [',', ';', '\t'] as const

const detectDelimiter = (text: string): string => {
  const counts = new Map<string, number>(DELIMITERS.map((delimiter) => [delimiter, 0]))
  let inQuotes = false
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index]
    if (char === '"') {
      if (inQuotes && text[index + 1] === '"') {
        index += 1
      } else {
        inQuotes = !inQuotes
      }
      continue
    }
    if (!inQuotes && (char === '\n' || char === '\r')) break
    if (!inQuotes && counts.has(char)) {
      counts.set(char, (counts.get(char) ?? 0) + 1)
    }
  }

  let best = ','
  let bestCount = -1
  for (const delimiter of DELIMITERS) {
    const count = counts.get(delimiter) ?? 0
    if (count > bestCount) {
      best = delimiter
      bestCount = count
    }
  }
  return best
}

/** Матрица строк CSV; полностью пустые строки пропускаются. */
export const parseCsvRows = (text: string): string[][] => {
  const source = text.replace(/^\uFEFF/, '')
  const delimiter = detectDelimiter(source)
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let inQuotes = false

  for (let index = 0; index < source.length; index += 1) {
    const char = source[index]

    if (inQuotes) {
      if (char === '"') {
        if (source[index + 1] === '"') {
          field += '"'
          index += 1
        } else {
          inQuotes = false
        }
      } else {
        field += char
      }
      continue
    }

    if (char === '"' && field === '') {
      inQuotes = true
      continue
    }
    if (char === delimiter) {
      row.push(field)
      field = ''
      continue
    }
    if (char === '\n' || char === '\r') {
      if (char === '\r' && source[index + 1] === '\n') index += 1
      row.push(field)
      field = ''
      if (row.some((cell) => cell.trim() !== '')) rows.push(row)
      row = []
      continue
    }
    field += char
  }

  if (field !== '' || row.length > 0) {
    row.push(field)
    if (row.some((cell) => cell.trim() !== '')) rows.push(row)
  }

  return rows
}

const parseCsvNumber = (value: string): number | null => {
  const normalized = value.trim().replace(',', '.')
  if (!normalized) return null
  const parsed = Number(normalized)
  return Number.isFinite(parsed) ? parsed : null
}

const splitCoordinateTokens = (value: string): string[] => {
  const trimmed = value.trim()
  if (!trimmed) return []

  let tokens: string[]
  if (/[;|]/.test(trimmed)) {
    tokens = trimmed.split(/[;|]+/)
  } else if (/\s/.test(trimmed)) {
    tokens = trimmed.split(/\s+/)
  } else {
    tokens = trimmed.split(',')
  }

  return tokens.flatMap((token) => {
    const cleaned = token.trim().replace(/^,+|,+$/g, '')
    if (!cleaned) return []
    if (cleaned.includes(',') && !/^[+-]?\d+,\d+$/.test(cleaned)) {
      return cleaned
        .split(',')
        .map((part) => part.trim())
        .filter(Boolean)
    }
    return [cleaned]
  })
}

const looksLikeLongitude = (value: number): boolean => Math.abs(value) > 90

/**
 * Пара `[долгота, широта]` из одной ячейки.
 *
 * По умолчанию порядок как в GeoJSON — долгота, широта. Если одно из чисел
 * заведомо не помещается в широту, порядок определяется однозначно.
 */
export const parseCsvCoordinatePair = (value: string): [number, number] | null => {
  const tokens = splitCoordinateTokens(value)
  if (tokens.length < 2) return null

  const first = parseCsvNumber(tokens[0])
  const second = parseCsvNumber(tokens[1])
  if (first === null || second === null) return null

  let longitude = first
  let latitude = second
  if (looksLikeLongitude(second) && !looksLikeLongitude(first)) {
    longitude = second
    latitude = first
  }

  if (Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return null
  return [longitude, latitude]
}

export const parseCsvLatLon = (
  latitudeValue: string,
  longitudeValue: string,
): [number, number] | null => {
  const latitude = parseCsvNumber(latitudeValue)
  const longitude = parseCsvNumber(longitudeValue)
  if (latitude === null || longitude === null) return null
  if (Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return null
  return [longitude, latitude]
}
