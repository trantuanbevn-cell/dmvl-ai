// Bố cục ảnh trong ô "Hình ảnh phối cảnh" và "Hình ảnh vật liệu": MỘT khung chuẩn dùng chung cho
// phần mềm, Excel và PDF/Xem trước → hai cột luôn cùng cỡ, ảnh bám mép trên-trái, 2–3 ảnh tự xếp theo tỷ lệ.
// Toạ độ chuẩn hoá: chiều rộng khung = 1, chiều cao khung = BOX_HR.
import type { Entry, Occurrence, Page } from './types'
import { pickShots } from './pickShots'
import { viewCanvas, regionCanvas } from './crop'
import { extrasOf } from './matImages'

// Khổ ảnh thống nhất: MỌI vật liệu (1 hay 3 ảnh) đều dùng chung một khung cỡ vừa phải,
// nên khối ảnh các dòng nhìn đều nhau, không chỗ quá to chỗ quá nhỏ.
export const BOX_W = 190                    // px khi xuất
export const BOX_HR = 1                     // cao/rộng tối đa (khung vuông): ảnh ngang & vuông lấp kín bề ngang ô
export const BOX_H = Math.round(BOX_W * BOX_HR)
export const COL_CHARS = 28                 // bề rộng cột Excel của cả hai cột ảnh

export type Lay = { x: number; y: number; w: number }
export type URect = { x: number; y: number; w: number; h: number }
export type BoxItem = { src: string; ar: number; raw?: boolean; note?: string | null }
const okLay = (l: Lay | null | undefined): l is Lay => !!l && typeof l.w === 'number' && l.w > 0.04 && typeof l.x === 'number' && typeof l.y === 'number'
export const isManual = (n: number, lays: (Lay | null | undefined)[]) => n > 0 && lays.length === n && lays.every(okLay)
/** Có bố cục chỉnh tay đủ cho mọi ảnh → dùng; không thì tự xếp (diện tích ảnh bằng nhau) */
export function layoutBox(ars: number[], lays: (Lay | null | undefined)[], area?: number): URect[] {
  if (isManual(ars.length, lays)) return ars.map((ar, i) => ({ x: lays[i]!.x, y: lays[i]!.y, w: lays[i]!.w, h: lays[i]!.w / ar }))
  return autoBox(ars, Math.min(area ?? Infinity, fitArea(ars)))
}

const GAP = 0.025                           // khe giữa các ảnh (theo bề rộng khung)

/** Xếp hàng cho 1–3 ảnh: ưu tiên NẰM NGANG (cạnh nhau) để khối ảnh không bị dài;
 *  chỉ xếp chồng khi các ảnh đều là ảnh ngang (dẹt), vì cạnh nhau sẽ quá bé. */
function rowsFor(ars: number[]): number[][] {
  const n = ars.length, wide = (a: number) => a >= 1.8, tall = (a: number) => a <= 0.85
  if (n <= 1) return [[0]]
  if (n === 2) return ars.every(wide) ? [[0], [1]] : [[0, 1]]
  if (ars.every(wide)) return [[0], [1], [2]]
  if (ars.every(tall)) return [[0, 1, 2]]
  const w = ars.indexOf(Math.max(...ars))          // ảnh ngang nhất xuống hàng dưới, 2 ảnh kia lên trên
  return [ars.map((_, i) => i).filter(i => i !== w), [w]]
}
/** Diện tích lớn nhất mà MỖI ảnh có thể có trong khung (mọi ảnh cùng diện tích) */
export function fitArea(ars: number[]): number {
  if (!ars.length) return 0
  const rows = rowsFor(ars), gaps = GAP * (rows.length - 1)
  let A = Math.min(...rows.map(r => ((1 - GAP * (r.length - 1)) / r.reduce((s, i) => s + Math.sqrt(ars[i]), 0)) ** 2))
  const totH = (a: number) => rows.reduce((s, r) => s + Math.max(...r.map(i => Math.sqrt(a * ars[i]) / ars[i])), 0)
  const t = totH(A)
  if (t + gaps > BOX_HR) { const sc = Math.max(0, BOX_HR - gaps) / t; A *= sc * sc }
  return A
}
/** Bố cục trong khung 1 × BOX_HR: mọi ảnh cùng diện tích A, hàng căn giữa, bám mép trên */
function autoBox(ars: number[], A: number): URect[] {
  if (!ars.length) return []
  const rows = rowsFor(ars)
  const w0 = ars.map(x => Math.sqrt(A * x)), h0 = ars.map((x, i) => w0[i] / x)
  const out: URect[] = []
  let y = 0
  for (const r of rows) {
    const rw = r.reduce((s, i) => s + w0[i], 0) + GAP * (r.length - 1)
    let x = Math.max(0, (1 - rw) / 2)
    for (const i of r) { out[i] = { x, y, w: w0[i], h: h0[i] }; x += w0[i] + GAP }
    y += Math.max(...r.map(i => h0[i])) + GAP
  }
  return out
}
/** Diện tích chung cho HAI ô ảnh của cùng một dòng (phối cảnh ↔ vật liệu) để hai bên cân nhau.
 *  Ô đã chỉnh tay thì không tham gia (giữ nguyên bố cục người dùng đặt). */
export function pairArea(a: { ars: number[]; lays: (Lay | null | undefined)[] }, b: { ars: number[]; lays: (Lay | null | undefined)[] }): number | undefined {
  const f = (x: typeof a) => (x.ars.length && !isManual(x.ars.length, x.lays) ? fitArea(x.ars) : undefined)
  const va = f(a), vb = f(b)
  return va != null && vb != null ? Math.min(va, vb) : va ?? vb
}
export const usedH = (rc: URect[]) => rc.length ? Math.min(BOX_HR, Math.max(...rc.map(q => q.y + q.h))) : 0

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
export function boxHtml(items: BoxItem[], rc: URect[], esc: (s: string) => string) {
  if (!items.length || !rc.length) return ''
  const uh = usedH(rc), pc = (v: number) => (v * 100).toFixed(2) + '%'
  return `<div class="iwrap"><div class="ibox" style="padding-bottom:${pc(uh)}">` + rc.map((q, i) => `<img src="${esc(items[i].src)}" style="left:${pc(q.x)};top:${pc(q.y / uh)};width:${pc(q.w)};height:${pc(q.h / uh)}${items[i].raw ? ';object-fit:contain' : ''}">`).join('') + '</div></div>'
}
