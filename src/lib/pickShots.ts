import type { Occurrence } from './types'

/** Chọn tối đa `max` ảnh phối cảnh để đưa vào cột "Hình ảnh phối cảnh" của bản xuất.
 *  Thứ tự ưu tiên: ảnh có ghi chú, độ tin cậy cao; mỗi phòng/khu vực lấy một ảnh trước (để thấy được nhiều khu vực), còn chỗ mới lấy thêm ảnh thứ hai cùng phòng. */
export function pickShots(occ: Occurrence[], max = 3): Occurrence[] {
  const ok = occ.filter(o => o.bbox && (o.page_id || o.view?.img)).sort((a, b) => (b.note ? 1 : 0) - (a.note ? 1 : 0) || (b.confidence ?? 0) - (a.confidence ?? 0))
  // người dùng đã chọn ảnh đưa ra bản xuất (⭐) → chỉ dùng các ảnh đó
  const picked = ok.filter(o => o.view?.pick)
  if (picked.length) return picked.slice(0, max)
  const out: Occurrence[] = [], seen = new Set<string>()
  for (const o of ok) { const k = o.room_id ?? o.page_id ?? o.id; if (!seen.has(k)) { seen.add(k); out.push(o) } }
  for (const o of ok) if (!out.includes(o)) out.push(o)
  return out.slice(0, max)
}

export type Rect = { i: number; x: number; y: number; w: number; h: number }
/** Xếp n (≤3) ảnh theo tỷ lệ w/h vào khung W×H sao cho tổng diện tích ảnh lớn nhất:
 *  thử mọi thứ tự và mọi cách chia hàng (vd 2 ảnh đứng cạnh nhau ở trên + ảnh dài ở dưới); mỗi hàng cùng chiều cao, lấp kín bề ngang. */
export function packShots(ars: number[], W: number, H: number, gap = 4, align: 'center' | 'top' = 'center'): Rect[] {
  const n = ars.length
  if (!n) return []
  const idx = ars.map((_, i) => i)
  const perms = (a: number[]): number[][] => a.length <= 1 ? [a] : a.flatMap((x, k) => perms([...a.slice(0, k), ...a.slice(k + 1)]).map(p => [x, ...p]))
  let best: { score: number; rects: Rect[] } | null = null
  for (const p of perms(idx)) for (let mask = 0; mask < 1 << (n - 1); mask++) {
    const rows: number[][] = [[p[0]]]
    for (let k = 1; k < n; k++) { if (mask >> (k - 1) & 1) rows.push([p[k]]); else rows[rows.length - 1].push(p[k]) }
    const hs = rows.map(r => (W - gap * (r.length - 1)) / r.reduce((s, i) => s + ars[i], 0))
    const tot = hs.reduce((s, h) => s + h, 0) + gap * (rows.length - 1)
    const sc = Math.min(1, H / tot)
    const rects: Rect[] = []
    let y = align === 'top' ? 0 : (H - tot * sc) / 2
    rows.forEach((r, ri) => {
      const h = hs[ri] * sc, rw = r.reduce((s, i) => s + ars[i] * h, 0) + gap * (r.length - 1)
      let x = align === 'top' ? 0 : (W - rw) / 2
      for (const i of r) { rects.push({ i, x, y, w: ars[i] * h, h }); x += ars[i] * h + gap }
      y += h + gap * sc
    })
    const score = rects.reduce((s, q) => s + q.w * q.h, 0)
    if (!best || score > best.score * 1.002) best = { score, rects }
  }
  return best!.rects
}
