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
