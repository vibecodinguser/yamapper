import { buildPreviewShapePath, type UploadPreviewShape } from '@/lib/upload_preview'

type UploadPreviewThumbProps = {
  shapes: UploadPreviewShape[]
  size?: number
}

export const UploadPreviewThumb = ({ shapes, size = 48 }: UploadPreviewThumbProps) => {
  if (shapes.length === 0) return null

  return (
    <svg
      className="upload-preview-thumb"
      viewBox="0 0 100 100"
      width={size}
      height={size}
      aria-hidden="true"
      focusable="false"
    >
      {shapes.map((shape) => {
        if (shape.points.length === 1) {
          const [point] = shape.points
          return (
            <circle
              key={shape.id}
              className="upload-preview-thumb-point"
              cx={point.x}
              cy={point.y}
              r={3}
            />
          )
        }
        return (
          <path
            key={shape.id}
            className={
              shape.closed
                ? 'upload-preview-thumb-shape upload-preview-thumb-shape--filled'
                : 'upload-preview-thumb-shape'
            }
            d={buildPreviewShapePath(shape)}
            vectorEffect="non-scaling-stroke"
          />
        )
      })}
    </svg>
  )
}
