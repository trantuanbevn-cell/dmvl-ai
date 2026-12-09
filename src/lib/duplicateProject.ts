// Nhân bản dự án: tạo một dự án MỚI giống hệt dự án gốc (phòng, trang/phối cảnh, mặt bằng, mã vật liệu, vị trí khoanh,
// cảnh báo, quy tắc, mục QC đã bỏ qua, thành viên + toàn bộ file ảnh/PDF trong kho). Dự án gốc KHÔNG bị đụng tới.
// Mọi id được cấp mới; các chỗ nhắc id cũ (liên kết giữa bảng, sym_map, đường dẫn file…) được đổi theo.
import { supabase, BUCKET } from './supabase'
import type { Project } from './types'

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi
const chunk = <T,>(a: T[], n: number) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n))

async function all(table: string, col: string, val: string) {
  const out: any[] = []
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase.from(table).select('*').eq(col, val).range(from, from + 999)
    if (error) throw new Error(`${table}: ${error.message}`)
    out.push(...(data ?? [])); if ((data ?? []).length < 1000) return out
  }
}
async function allIn(table: string, col: string, ids: string[]) {
  const out: any[] = []
  for (const part of chunk(ids, 150)) {
    for (let from = 0; ; from += 1000) {
      const { data, error } = await supabase.from(table).select('*').in(col, part).range(from, from + 999)
      if (error) throw new Error(`${table}: ${error.message}`)
      out.push(...(data ?? [])); if ((data ?? []).length < 1000) break
    }
  }
  return out
}
/** Liệt kê mọi file trong kho dưới thư mục `prefix` (đệ quy). */
async function listFiles(prefix: string): Promise<string[]> {
  const out: string[] = []
  for (let off = 0; ; off += 1000) {
    const { data, error } = await supabase.storage.from(BUCKET).list(prefix, { limit: 1000, offset: off })
    if (error) throw new Error('Kho file: ' + error.message)
    for (const it of data ?? []) {
      const p = `${prefix}/${it.name}`
      if ((it as any).id) out.push(p); else out.push(...await listFiles(p))
    }
    if ((data ?? []).length < 1000) return out
  }
}
async function pool<T>(items: T[], n: number, fn: (x: T, i: number) => Promise<void>) {
  let i = 0
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => { while (i < items.length) { const k = i++; await fn(items[k], k) } }))
}

export async function duplicateProject(src: Project, newName: string, log: (m: string) => void): Promise<string> {
  const sid = src.id
  log('Đang đọc dữ liệu dự án gốc…')
  const rooms = await all('rooms', 'project_id', sid)
  const pages = await all('pages', 'project_id', sid)
  const floors = await all('floor_plans', 'project_id', sid)
  const entries = await all('entries', 'project_id', sid)
  const occs = entries.length ? await allIn('occurrences', 'entry_id', entries.map(e => e.id)) : []
  const warns = await all('warnings', 'project_id', sid)
  const rules = await all('project_rules', 'project_id', sid).catch(() => [])
  const ignores = await all('qc_ignores', 'project_id', sid).catch(() => [])
  const members = await all('project_members', 'project_id', sid).catch(() => [])

  // Bảng đổi id: mọi id của dự án gốc → id mới
  const map = new Map<string, string>()
  const nid = crypto.randomUUID(); map.set(sid.toLowerCase(), nid)
  for (const r of [...rooms, ...pages, ...floors, ...entries, ...occs, ...warns, ...rules]) if (r.id) map.set(String(r.id).toLowerCase(), crypto.randomUUID())
  const swap = (s: string) => s.replace(UUID, m => map.get(m.toLowerCase()) ?? m)
  const conv = <T,>(row: T): T => JSON.parse(swap(JSON.stringify(row)))

  // 1) Dự án
  log('Đang tạo dự án mới…')
  const { id: _i, created_at: _c, created_by: _b, ...prest } = src as any
  const proj = conv({ ...prest, id: sid }) as any
  const { error: pe } = await supabase.from('projects').insert({ ...proj, id: nid, name: newName, finished_at: null, finish_info: null })
  if (pe) throw new Error('Tạo dự án: ' + pe.message)

  try {
    // 2) File trong kho (ảnh trang, phối cảnh, ảnh vật liệu, PDF/DXF mặt bằng, mô hình 3D…)
    log('Đang liệt kê file…')
    const files = await listFiles(sid)
    let done = 0
    await pool(files, 6, async f => {
      const { error } = await supabase.storage.from(BUCKET).copy(f, swap(f))
      if (error && !/exists/i.test(error.message)) throw new Error(`Chép file ${f}: ${error.message}`)
      done++; if (done % 10 === 0 || done === files.length) log(`Đang chép file ${done}/${files.length}…`)
    })

    // 3) Các bảng dữ liệu (theo thứ tự khoá liên kết)
    const put = async (table: string, rows: any[], label: string) => {
      for (const [k, part] of chunk(rows, 300).entries()) {
        log(`Đang chép ${label} ${Math.min((k + 1) * 300, rows.length)}/${rows.length}…`)
        const { error } = await supabase.from(table).insert(part)
        if (error) throw new Error(`${label}: ${error.message}`)
      }
    }
    await put('rooms', rooms.map(conv), 'phòng')
    await put('pages', pages.map(conv), 'trang/phối cảnh')
    await put('floor_plans', floors.map(conv), 'mặt bằng')
    // mã cha trước, mã con sau (khoá parent_id)
    const ids = new Set(entries.map(e => e.id)), depth = (e: any): number => (e.parent_id && ids.has(e.parent_id) ? 1 + depth(entries.find(x => x.id === e.parent_id)) : 0)
    const sorted = [...entries].sort((a, b) => depth(a) - depth(b))
    await put('entries', sorted.map(conv), 'mã vật liệu')
    await put('occurrences', occs.map(conv), 'vị trí khoanh')
    await put('warnings', warns.map(conv), 'cảnh báo')
    if (rules.length) await put('project_rules', rules.map(conv), 'quy tắc')
    if (ignores.length) await put('qc_ignores', ignores.map(({ id: _x, ...r }: any) => conv(r)), 'mục QC đã bỏ qua')
    const others = members.map((m: any) => ({ project_id: nid, user_id: m.user_id }))
    if (others.length) await supabase.from('project_members').upsert(others, { onConflict: 'project_id,user_id', ignoreDuplicates: true })
  } catch (e) {
    // lỗi giữa chừng → xoá dự án dở dang (dữ liệu bảng xoá theo), dự án gốc không bị ảnh hưởng
    log('Lỗi, đang dọn bản sao dở dang…')
    await supabase.from('projects').delete().eq('id', nid)
    const left = await listFiles(nid).catch(() => [] as string[])
    for (const part of chunk(left, 100)) await supabase.storage.from(BUCKET).remove(part)
    throw e
  }
  log('Xong')
  return nid
}
