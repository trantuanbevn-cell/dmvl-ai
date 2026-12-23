// Duyệt mã + KHOÁ ký hiệu bản vẽ.
// Danh mục đã duyệt là đã gửi đi và đồng bộ với hồ sơ, nên ký hiệu của nó không được phép nhảy
// khi sau này thêm vật liệu mới vào cùng nhóm. Khoá = ghi đúng ký hiệu đang hiển thị vào sym_manual.
import { supabase } from './supabase'
import { symbolMap } from './sections'
import type { Entry } from './types'

const canLock = (e: Entry) => 'sym_manual' in e && !(e.sym_manual ?? '').trim() && e.status !== 'rejected'
/** Các mã đã duyệt nhưng ký hiệu chưa khoá (dữ liệu cũ, duyệt trước khi có tính năng này) */
export const unlockedApproved = (all: Entry[]) => all.filter(e => e.status === 'approved' && canLock(e))

export async function lockSymbols(list: Entry[], all: Entry[]) {
  const map = symbolMap(all), rows = list.filter(canLock)
  for (let i = 0; i < rows.length; i += 8) {
    const r = await Promise.all(rows.slice(i, i + 8).map(e => supabase.from('entries').update({ sym_manual: map.get(e.id) ?? e.code }).eq('id', e.id)))
    const err = r.find(x => x.error)?.error; if (err) return err
  }
  return null
}
/** Duyệt một hoặc nhiều mã: khoá ký hiệu trước rồi mới đổi trạng thái */
export async function approveEntries(ids: string[], all: Entry[]) {
  const set = new Set(ids)
  const err = await lockSymbols(all.filter(e => set.has(e.id)), all)
  if (err) return err
  const { error } = await supabase.from('entries').update({ status: 'approved' }).in('id', ids)
  return error ?? null
}
