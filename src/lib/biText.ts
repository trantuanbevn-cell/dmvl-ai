// Dàn chữ song ngữ cho file xuất: mỗi ý một dòng tiếng Việt (in đậm) rồi ngay bên dưới một dòng tiếng Anh (in nghiêng) – không bao giờ chung một dòng.
import { tx, type Lang } from './sections'
import { translateLine } from './specTranslate'
import { compEn } from './specs'
import { STATUS_VN, STATUS_EN } from './types'
import { CATEGORIES } from './codes'
import type { Entry } from './types'

export type Run = { t: string; k: 'vn' | 'en' | 'n' }
export type Seg = { t: string; k: 'vn' | 'en' | 'n'; runs?: Run[] } // runs: một đoạn gồm nhiều cặp VN / EN nối liền (danh sách phòng dài)
const lines = (s: string) => s.split('\n').map(x => x.trim()).filter(Boolean)
/** Một ý: song ngữ → dòng VN rồi dòng EN; một ngôn ngữ → như cũ */
export function pair(vn: string | null | undefined, en: string | null | undefined, L: Lang): Seg[] {
  const a = (vn ?? '').trim(), b = (en ?? '').trim()
  if (L === 'vn') return lines(a).map(t => ({ t, k: 'n' as const }))
  if (L === 'en') return lines(b || a).map(t => ({ t, k: 'n' as const }))
  // nhiều dòng mà VN và EN cùng số dòng → xếp xen kẽ từng ý: dòng VN rồi ngay dưới là dòng EN tương ứng (cùng nguyên tắc mọi ô)
  const la = lines(a), lb = lines(b)
  if (b && b !== a && la.length >= 2 && la.length === lb.length) return la.flatMap((t, i) => [{ t, k: 'vn' as const }, { t: lb[i], k: 'en' as const }])
  const out: Seg[] = la.map(t => ({ t, k: 'vn' as const }))
  if (b && b !== a) out.push(...lines(b).map(t => ({ t, k: 'en' as const })))
  return out
}
const one = (t: string): Seg[] => (t ? [{ t, k: 'n' }] : [])
/** Chuỗi h(): “VN\nEN” khi song ngữ → hai dòng đúng loại */
export const splitBoth = (s: string, both: boolean): Seg[] => (both ? s.split('\n').map((t, i) => ({ t, k: i === 0 ? 'vn' as const : 'en' as const })) : one(s))

/** Mô tả: nếu thông số tiếng Việt là nhiều dòng “Tên: giá trị” mà bản EN lưu sẵn không cùng cấu trúc (vd EN do AI viết từ trước, VN lấy từ trang hãng) → dịch từng dòng VN sang EN để hai bên khớp nhau */
function descPairs(e: Entry, L: Lang): Seg[] {
  // Khi “Thông số” trống thì dùng ô “Vật liệu/màu” (cả VN lẫn EN) – vẫn phải xếp xen kẽ từng dòng VN rồi EN như mọi ô khác, không dồn cả khối VN rồi cả khối EN
  const useMat = !(e.desc_vn ?? '').trim()
  const vn = ((useMat ? e.material_vn : e.desc_vn) ?? '').split('\n').map(x => x.trim()).filter(Boolean), en = ((useMat ? (e.desc_en || e.material_en) : e.desc_en) ?? '').split('\n').map(x => x.trim()).filter(Boolean)
  if (L !== 'vn' && vn.length >= 2 && en.length !== vn.length) {
    const tr = vn.map(translateLine)
    if (L === 'en') return tr.map(t => ({ t: t.en, k: 'n' as const }))
    return vn.flatMap((t, i) => [{ t, k: 'vn' as const }, { t: tr[i].en, k: 'en' as const }])
  }
  if (L === 'both' && vn.length >= 2 && vn.length === en.length) return vn.flatMap((t, i) => [{ t, k: 'vn' as const }, { t: en[i], k: 'en' as const }])
  return pair(e.desc_vn || e.material_vn, e.desc_en || e.material_en, L)
}
/** Dòng "Vật liệu / màu" (material) – bảng trong phần mềm hiển thị ngay dưới tên, bản xuất cũng phải có (trừ khi đã nằm sẵn trong thông số hoặc trùng tên) */
function materialPairs(e: Entry, L: Lang): Seg[] {
  const vn = (e.material_vn ?? '').split('\n').map(x => x.trim()).filter(Boolean); if (!vn.length || !(e.desc_vn ?? '').trim()) return []   // desc trống → descPairs đã lấy material
  const keep = vn   // giống màn hình: luôn hiện đủ các dòng Vật liệu/màu (không tự ẩn dòng trùng với thông số)
  if (!keep.length) return []
  if (L === 'vn') return keep.map(t => ({ t, k: 'n' as const }))
  const enAll = (e.material_en ?? '').split('\n').map(x => x.trim()).filter(Boolean)
  const en = enAll.length === vn.length ? vn.map((l, i) => (keep.includes(l) ? enAll[i] : '')).filter(Boolean) : keep.map(l => translateLine(l).en)
  if (L === 'en') return en.map(t => ({ t, k: 'n' as const }))
  return keep.flatMap((t, i) => [{ t, k: 'vn' as const }, ...(en[i] && en[i] !== t ? [{ t: en[i], k: 'en' as const }] : [])])
}
export type EntryCells = { cat: Seg[]; loc: Seg[]; loc2: Seg[]; spec: Seg[]; brand: Seg[]; note: Seg[] }
export const allRoomsCount = (locs: { room: { id: string } }[], rooms: { id: string; name_vn: string | null }[]) => { const real = rooms.filter(r => !/^\s*tất cả/i.test(r.name_vn ?? '')); return real.length > 1 && real.every(r => locs.some(l => l.room.id === r.id)) ? real.length : 0 }
export function entryCells(e: Entry, L: Lang, occCats: string[], locs: { room: { name_vn: string; name_en: string | null } }[], fin: { vn: string; en: string }[] = [], allRooms = 0): EntryCells {
  const flat = (s: string | null | undefined) => (s ?? '').replace(/\n/g, ' ')
  // Cột Hạng mục phải GIỐNG màn hình: màn hình hiện ô “Bộ phận áp dụng” (part) → ưu tiên part; chỉ khi trống mới dùng loại hạng mục ẩn (category) của vị trí
  const byCat = occCats.flatMap(k => { const c = CATEGORIES.find(z => z.key === k); return c ? pair(c.vn, c.en, L) : one(k) })
  const byPart = pair(e.part_vn, e.part_en, L)
  const cat = byPart.length ? byPart : byCat
  // Nhiều phòng (>10): chia hai cột nhỏ (cột Vị trí + cột Vị trí phụ cạnh bên), mỗi phòng một mục: tiếng Việt đậm, tiếng Anh nghiêng ngay bên dưới – giống màn hình
  const roomLines = (ls: typeof locs) => ls.flatMap(l => pair(flat(l.room.name_vn), flat(l.room.name_en), L))
  const split = locs.length > 10 && !(allRooms > 1 && locs.length >= allRooms)
  const half = Math.ceil(locs.length / 2)
  const locNote = pair(e.loc_note_vn, e.loc_note_en, L)
  const loc0: Seg[] = !locs.length ? pair('(chưa gán phòng)', '(no room assigned)', L)
    : allRooms > 1 && locs.length >= allRooms ? pair('★ Tất cả các phòng', '★ All rooms', L) // áp dụng cho mọi phòng → ghi gọn, không liệt kê
    : split ? roomLines(locs.slice(0, half)) : roomLines(locs)
  const loc: Seg[] = [...loc0, ...locNote]
  const loc2: Seg[] = split ? roomLines(locs.slice(half)) : []
  const lab = (a: string, b: string, vn: string | null | undefined, en: string | null | undefined) => pair(vn ? `${a}: ${vn}` : '', vn || en ? `${b}: ${en || vn}` : '', L)
  const spec = [...pair(e.name_vn, e.name_en, L), ...materialPairs(e, L), ...descPairs(e, L), ...fin.flatMap(f => pair(f.vn, f.en, L)),
    ...(e.composition ? lab('Cấu tạo', 'Composition', e.composition, (e.composition_en ?? '').trim() || compEn(e.composition)) : [])]
  const originEn = (v: string) => v.replace(/hoặc tương đương/gi, 'or equivalent').replace(/\bViệt Nam\b/g, 'Vietnam').replace(/\bTrung Quốc\b/g, 'China').replace(/\bNhật Bản\b/g, 'Japan').replace(/\bHàn Quốc\b/g, 'South Korea').replace(/\bÝ\b/g, 'Italy').replace(/\bĐức\b/g, 'Germany').replace(/\bTây Ban Nha\b/g, 'Spain').replace(/\bThái Lan\b/g, 'Thailand').replace(/\bMalaysia\b/g, 'Malaysia').replace(/\bẤn Độ\b/g, 'India').replace(/\bThổ Nhĩ Kỳ\b/g, 'Turkey').replace(/\bPháp\b/g, 'France').replace(/\bMỹ\b/g, 'USA').replace(/\bĐài Loan\b/g, 'Taiwan').replace(/\bchâu Âu\b/gi, 'Europe').replace(/\bnhập khẩu\b/gi, 'imported')
  const o = (e.origin ?? '').trim(), b = (e.brand ?? '').trim()   // dòng 1: xuất xứ; dòng 2: hãng / thương hiệu – luôn kèm nhãn
  const brand = [...(o ? pair(`Xuất xứ: ${o}`, `Origin: ${originEn(o)}`, L) : []), ...(b ? pair(`Thương hiệu: ${b}`, `Brand: ${b}`, L) : [])]
  const note = [...pair(e.note_vn, e.note_en, L), ...(e.status !== 'approved' ? pair(`[${STATUS_VN[e.status]}]`, `[${STATUS_EN[e.status]}]`, L) : [])]
  return { cat, loc, loc2, spec, brand, note }
}
export const hostOf = (u: string) => { try { return new URL(u).hostname.replace(/^www\./, '') } catch { return u.slice(0, 30) } }

/** Gán dòng vào ô Excel: song ngữ → richText (VN đậm, EN nghiêng) */
export function setLines(cell: any, ls: Seg[], size: number, color: string, both: boolean, bold = false) {
  if (!both) { cell.value = ls.map(l => l.t).join('\n'); cell.font = { name: 'Arial', size, bold, color: { argb: color } }; return }
  const f = (r: { k: string }) => ({ name: 'Arial', size, bold: bold || r.k === 'vn', italic: r.k === 'en', color: { argb: color } })
  cell.value = { richText: ls.flatMap((l, i) => (l.runs ? l.runs.map((r, j) => ({ text: r.t + (j === l.runs!.length - 1 && i < ls.length - 1 ? '\n' : ''), font: f(r) })) : [{ text: l.t + (i < ls.length - 1 ? '\n' : ''), font: f(l) }])) }
}
/** Số dòng hiển thị của ô (có tính xuống dòng do hẹp) – để đặt chiều cao hàng đủ chỗ */
export const wrapCount = (ls: Seg[], width: number, size = 9) => ls.reduce((n, l) => n + Math.max(1, Math.ceil(l.t.length / (width * (size >= 10 ? 1.05 : 1.15) * (l.k === 'vn' ? 0.92 : 1)))), 0)
/** Chiều rộng cột vừa đủ để phần lớn dòng nằm gọn một dòng */
export function fitWidth(all: Seg[][], min: number, max: number) {
  const lens = all.flat().map(l => l.t.length).sort((a, b) => a - b)
  if (!lens.length) return min
  const p = lens[Math.min(lens.length - 1, Math.floor(lens.length * 0.9))]
  return Math.max(min, Math.min(max, Math.ceil(p / 1.1) + 2))
}
export const ln = (vn: string, en: string, L: Lang) => pair(vn, en, L)
export { tx }
