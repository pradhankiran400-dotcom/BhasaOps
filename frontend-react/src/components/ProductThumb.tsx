import { useEffect, useState } from 'react'
import {
  resolveProductVisual,
  type ProductVisualOverride,
} from '../utils/productVisuals'

interface Props {
  product: { id: number; name: string; aliases?: string; image_url?: string | null }
  visualOverrides?: Record<number, ProductVisualOverride>
  sizeClass?: string
}

/** Safe product thumbnail with First-Letter Monogram fallback so broken image icons never appear. */
export function ProductThumb({ product, visualOverrides, sizeClass = 'h-10 w-10' }: Props) {
  const { mode, src, letter, preset, isCustomUrl } = resolveProductVisual(product, visualOverrides)
  const [failedUrl, setFailedUrl] = useState<string | null>(null)

  useEffect(() => {
    setFailedUrl(null)
  }, [src])

  const imageBroken = isCustomUrl && failedUrl === src
  const showMonogram = mode === 'monogram' || imageBroken

  if (showMonogram) {
    return (
      <div
        aria-label={product.name}
        className={`flex shrink-0 items-center justify-center rounded-lg border border-[rgba(var(--accent-rgb),0.35)] bg-[rgba(var(--accent-rgb),0.12)] font-mono text-sm font-semibold text-[var(--accent)] select-none ${sizeClass}`}
      >
        {letter}
      </div>
    )
  }

  return (
    <div
      style={{ borderColor: preset.border, backgroundColor: preset.bg }}
      className={`relative shrink-0 overflow-hidden rounded-lg border ${sizeClass}`}
    >
      <img
        src={src}
        alt={product.name}
        loading="lazy"
        onError={() => {
          if (isCustomUrl && failedUrl !== src) {
            setFailedUrl(src)
          }
        }}
        className="h-full w-full object-cover"
      />
    </div>
  )
}
