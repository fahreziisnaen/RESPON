import type { PhotoFrame } from '../types'

const GRID_WIDTH = 1080
const GAP = 8

function loadImg(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload  = () => resolve(img)
    img.onerror = () => reject(new Error(`Gagal load: ${url}`))
    img.src = url
  })
}

interface Cell { x: number; y: number; w: number; h: number }

function layout(n: number, W: number): { cells: Cell[]; H: number } {
  const g = GAP
  const rh = Math.round(W * 0.60)   // row height ≈ 16:9.6

  if (n === 1) {
    return { cells: [{ x: 0, y: 0, w: W, h: rh }], H: rh }
  }
  if (n === 2) {
    const w = (W - g) / 2
    return {
      cells: [{ x: 0, y: 0, w, h: rh }, { x: w + g, y: 0, w, h: rh }],
      H: rh,
    }
  }
  if (n === 3) {
    // 1 full-width top, 2 bottom
    const bw = (W - g) / 2
    const bh = Math.round(bw * 0.72)
    return {
      cells: [
        { x: 0,      y: 0,        w: W,  h: rh },
        { x: 0,      y: rh + g,   w: bw, h: bh },
        { x: bw + g, y: rh + g,   w: bw, h: bh },
      ],
      H: rh + g + bh,
    }
  }
  if (n === 4) {
    const w = (W - g) / 2
    const h = Math.round(w * 0.72)
    return {
      cells: [
        { x: 0,      y: 0,      w, h },
        { x: w + g,  y: 0,      w, h },
        { x: 0,      y: h + g,  w, h },
        { x: w + g,  y: h + g,  w, h },
      ],
      H: 2 * h + g,
    }
  }
  // 5: 2 top + 3 bottom
  const tw = (W - g) / 2
  const th = Math.round(tw * 0.72)
  const bw = (W - 2 * g) / 3
  const bh = Math.round(bw * 0.72)
  return {
    cells: [
      { x: 0,            y: 0,        w: tw, h: th },
      { x: tw + g,       y: 0,        w: tw, h: th },
      { x: 0,            y: th + g,   w: bw, h: bh },
      { x: bw + g,       y: th + g,   w: bw, h: bh },
      { x: 2 * (bw + g), y: th + g,   w: bw, h: bh },
    ],
    H: th + g + bh,
  }
}

/** Aspect ratio (w/h) sel grid ke-i untuk n foto — dipakai cropper per-foto. */
export function gridCellAspect(n: number, i: number): number {
  const cnt = Math.max(1, Math.min(5, n))
  const { cells } = layout(cnt, GRID_WIDTH)
  const c = cells[Math.min(i, cells.length - 1)]
  return c ? c.w / c.h : 16 / 9
}

// Gambar foto ke sel dengan framing {s,x,y} (cover + zoom + geser %).
// Math IDENTIK dgn PhotoFramer agar preview cropper = hasil grid.
function drawFramed(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  cell: Cell,
  frame?: PhotoFrame,
) {
  const { x: cx, y: cy, w, h } = cell
  const iw = img.naturalWidth, ih = img.naturalHeight
  const base = Math.max(w / iw, h / ih)
  const k = base * (frame?.s ?? 1)
  const dispW = iw * k, dispH = ih * k
  const px = frame?.x ?? 0, py = frame?.y ?? 0
  const imgLeft = cx + w / 2 + (px / 100) * w - dispW / 2
  const imgTop  = cy + h / 2 + (py / 100) * h - dispH / 2
  ctx.save()
  ctx.beginPath()
  ctx.rect(cx, cy, w, h)
  ctx.clip()
  ctx.drawImage(img, imgLeft, imgTop, dispW, dispH)
  ctx.restore()
}

/** Combine up to 5 images into one grid JPEG blob. `frames` = framing per foto (opsional). */
export async function buildPhotoGrid(urls: string[], frames?: (PhotoFrame | undefined)[]): Promise<Blob> {
  if (!urls.length) throw new Error('No images')
  const images = await Promise.all(urls.map(loadImg))
  const { cells, H } = layout(images.length, GRID_WIDTH)

  const canvas = document.createElement('canvas')
  canvas.width  = GRID_WIDTH
  canvas.height = H
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#1a1a1a'
  ctx.fillRect(0, 0, GRID_WIDTH, H)

  images.forEach((img, i) => drawFramed(ctx, img, cells[i], frames?.[i]))

  return new Promise((resolve, reject) =>
    canvas.toBlob(
      b => (b ? resolve(b) : reject(new Error('Canvas toBlob failed'))),
      'image/jpeg',
      0.88,
    ),
  )
}
