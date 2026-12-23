// MỘT nguồn duy nhất chọn ảnh khoanh (hình phối cảnh) cho cả bảng trong app lẫn file xuất Excel/PDF.
// Trước đây app và bản xuất chọn riêng: khi các ảnh không có ghi chú và cùng độ tin cậy, app lấy theo thứ tự
// phòng trong cột "Vị trí" còn bản xuất lấy theo thứ tự dữ liệu trả về, nên file gửi khách ra ảnh của phòng khác.
import type { Occurrence, Room, Page } from './types'
import { locationsOf } from './locations'

/** Danh sách ảnh khoanh theo ĐÚNG thứ tự hiển thị trong bảng: mỗi phòng ở cột "Vị trí" một ảnh đại diện
 *  (ảnh có ghi chú ưu tiên, rồi đến độ tin cậy cao), sau đó là ảnh không gắn phòng và mọi ảnh có ghi chú. */
export function shotsAll(entryId: string, allOcc: Occurrence[], rooms: Room[], pages: Page[], focusId?: string | null): Occurrence[] {
  const withImg = allOcc.filter(o => o.entry_id === entryId && o.bbox && (o.page_id || o.view?.img))
  const locs = locationsOf(entryId, allOcc, rooms, pages)
  const best1 = new Map<string, Occurrence>()
  for (const o of withImg) {
    const k = o.room_id ?? o.id, c = best1.get(k)
    if (!c || (!!o.note && !c.note) || (!!o.note === !!c.note && (o.confidence ?? 0) > (c.confidence ?? 0))) best1.set(k, o)
  }
  const fo = focusId ? withImg.find(o => o.id === focusId) : undefined
  if (fo) best1.set(fo.room_id ?? fo.id, fo)
  const shots = [...locs.map(l => best1.get(l.room.id)).filter(Boolean) as Occurrence[], ...withImg.filter(o => !o.room_id)]
  for (const o of withImg) if (o.note && !shots.includes(o)) shots.push(o)
  if (fo) { const i = shots.indexOf(fo); if (i > 0) { shots.splice(i, 1); shots.unshift(fo) } }
  return shots.sort((a, b) => (b.note ? 1 : 0) - (a.note ? 1 : 0) || (b.confidence ?? 0) - (a.confidence ?? 0))
}
/** Số ảnh tối đa hiển thị cho một mã – dùng chung cho bảng trong app và file xuất */
export const MAX_SHOTS = 3
/** Ảnh đưa vào file xuất: đúng ảnh đầu tiên mà bảng trong app đang hiện cho mã đó (không có thì rỗng) */
export const shotForExport = (entryId: string, allOcc: Occurrence[], rooms: Room[], pages: Page[]): Occurrence | undefined =>
  shotsAll(entryId, allOcc, rooms, pages)[0]
