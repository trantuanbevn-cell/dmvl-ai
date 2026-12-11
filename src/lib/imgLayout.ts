// Bố cục ảnh trong ô "Hình ảnh phối cảnh" và "Hình ảnh vật liệu": MỘT khung chuẩn dùng chung cho
// phần mềm, Excel và PDF/Xem trước → hai cột luôn cùng cỡ, ảnh bám mép trên-trái, 2–3 ảnh tự xếp theo tỷ lệ.
// Toạ độ chuẩn hoá: chiều rộng khung = 1, chiều cao khung = BOX_HR.
import type { Entry, Occurrence, Page } from './types'
import { packShots, pickShots } from './pickShots'
import { viewCanvas, regionCanvas } from './crop'
import { extrasOf } from './matImages'

export const BOX_W = 230                    // px khi xuất
export const BOX_HR = 0.85                  // cao/rộng
export const BOX_H = Math.round(BOX_W * BOX_HR)
export const COL_CHARS = 34                 // bề rộng cột Excel của cả hai cột ảnh
export type Lay = { x: number; y: number; w: number }
export type URect = { x: number; y: number; w: number; h: number }
export type BoxItem = { src: string; ar: number; raw?: boolean; note?: string | null }

const okLay = (l: Lay | null | undefined): l is Lay => !!l && typeof l.w === 'number' && l.w > 0.04 && typeof l.x === 'number' && typeof l.y === 'number'

/** Có bố cục chỉnh tay đủ cho mọi ảnh → dùng; không thì tự xếp (bám trên cùng, trái sang phải) */
export function layoutBox(ars: number[], lays: (Lay | null | undefined)[]): URect[] {
  if (ars.length && lays.length === ars.length && lays.every(okLay)) return ars.map((ar, i) => ({ x: lays[i]!.x, y: lays[i]!.y, w: lays[i]!.w, h: lays[i]!.w / ar }))
  const out: URect[] = []
  for (const q of packShots(ars, 1, BOX_HR, 0.02, 'top')) out[q.i] = { x: q.x, y: q.y, w: q.w, h: q.h }
  return out
}
export const isManual = (n: number, lays: (Lay | null | undefined)[]) => n > 0 && lays.length === n && lays.every(okLay)

/** Ảnh phối cảnh đã chọn (≤3) → canvas → dữ liệu ảnh + tỷ lệ; `lays` lấy từ view.lay của từng lần xuất hiện */
export async function shotItems(occ: Occurrence[], pageById: Map<string, Page>, urls: Record<string, string>, maxEdge = 640) {
  const picked = pickShots(occ, 3), items: (BoxItem & { occ: Occurrence })[] = []
  for (const o of picked) {
    const p = o.page_id ? pageById.get(o.page_id) : undefined
    if (!p && !o.view?.img) continue
    try {
      const cv = await viewCanvas(p ? urls[p.image_path] : undefined, o.bbox!, o.view, o.view?.img ? urls[o.view.img] : undefined, maxEdge, true)
      items.push({ src: cv.toDataURL('image/jpeg', 0.92), ar: cv.width / cv.height, note: o.note, occ: o })
    } catch { /* bỏ ảnh lỗi */ }
  }
  return items
}
/** Ảnh vật liệu: ảnh chính + ≤2 ảnh phụ; ảnh ngoài bị chặn canvas thì dùng link gốc (chỉ HTML) */
export async function matItems(e: Entry, urls: Record<string, string>, maxEdge = 520): Promise<BoxItem[]> {
  const list: { src: string; region?: number[] | null }[] = []
  const main = e.mat_view?.img ? urls[e.mat_view.img] : e.product_image_url
  if (main) list.push({ src: main, region: e.mat_view?.region })
  for (const x of extrasOf(e)) { const s = x.img ? urls[x.img] : e.product_image_url; if (s) list.push({ src: s, region: x.region }) }
  const out: BoxItem[] = []
  for (const it of list) {
    try { const c = await regionCanvas(it.src, it.region, maxEdge); out.push({ src: c.toDataURL('image/png'), ar: c.width / c.height }) }
    catch { if (/^https?:/.test(it.src)) out.push({ src: it.src, ar: 1.3, raw: true }) }
  }
  return out
}
export const matLays = (e: Entry): (Lay | null)[] => ((e.mat_view as any)?.lay ?? []) as Lay[]

/** HTML của một khung ảnh (dùng cho Xem trước / in PDF) */
export function boxHtml(items: BoxItem[], lays: (Lay | null | undefined)[], esc: (s: string) => string) {
  if (!items.length) return ''
  const rc = layoutBox(items.map(i => i.ar), lays)
  return `<div class="ibox" style="width:${BOX_W}px;height:${BOX_H}px">` + rc.map((q, i) => `<img src="${esc(items[i].src)}" style="left:${(q.x * BOX_W).toFixed(1)}px;top:${(q.y * BOX_W).toFixed(1)}px;width:${(q.w * BOX_W).toFixed(1)}px;height:${(q.w / items[i].ar * BOX_W).toFixed(1)}px${items[i].raw ? ';object-fit:contain' : ''}">`).join('') + '</div>'
}
