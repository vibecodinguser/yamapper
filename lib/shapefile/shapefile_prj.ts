import JSZip from 'jszip'

export type StrippedShapefileZip = {
  /** ZIP без `.prj`: shpjs читает координаты в исходной CRS, а переводим их мы. */
  buffer: ArrayBuffer
  prjTexts: string[]
}

/**
 * Достаёт `.prj` из ZIP и убирает их перед разбором геометрии.
 *
 * shpjs умеет сам перепроецировать по `.prj`, но делает это молча и без отчёта
 * о системе координат. Нам нужно сначала получить исходные координаты, а затем
 * применить CRS явно — с предупреждением и возможностью выбора пользователем.
 */
export const stripShapefilePrjEntries = async (
  buffer: ArrayBuffer,
): Promise<StrippedShapefileZip> => {
  const zip = await JSZip.loadAsync(buffer)
  const prjTexts: string[] = []
  const prjNames: string[] = []

  for (const [name, file] of Object.entries(zip.files)) {
    if (!file.dir && /\.prj$/i.test(name)) {
      const text = (await file.async('string')).replace(/^\uFEFF/, '').trim()
      if (text) prjTexts.push(text)
      prjNames.push(name)
    }
  }

  if (prjNames.length === 0) {
    return { buffer, prjTexts: [] }
  }

  for (const name of prjNames) {
    zip.remove(name)
  }

  return {
    buffer: await zip.generateAsync({ type: 'arraybuffer' }),
    prjTexts,
  }
}
