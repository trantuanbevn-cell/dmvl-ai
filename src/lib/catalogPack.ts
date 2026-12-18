// NẠP GÓI DANH MỤC (.json): tạo MỘT dự án danh mục mới từ gói dữ liệu đã chuẩn bị sẵn (phòng, ảnh phối cảnh / mặt bằng,
// vật liệu đầy đủ thông số VN/EN, vùng khoanh trên phối cảnh, ảnh vật liệu). Dùng khi concept quá phức tạp để phần mềm tự đọc:
// người (hoặc trợ lý) đọc hiểu concept, đóng gói, nạp vào đây rồi người dùng vào kiểm tra. Luôn tạo dự án MỚI, không ghi đè.
import { supabase, BUCKET } from './supabase'
import { INTL } from './sections'

type PackEntry = Record<string, any> & { code: string; group_code: string; name_vn: string; mat?: string; mat_extra?: string[]; occ?: { room: string; page?: string; bbox?: number[] }[] }
export type CatalogPack = {
  format: 'dmvl-catalog-pack'; v: 1
  /** có id → BỔ SUNG / CẬP NHẬT vào dự án đã có (khớp vật liệu theo mã), không tạo dự án mới */
  project: { id?: string; name: string; location?: string | null; client?: string | null }
  rooms: { key: string; code: string; name_vn: string; name_en?: string; room_type?: string }[]
  pages: { key: string; page_no: number; kind: 'render' | 'plan' | 'other'; room?: string; image: string; thumb?: string; width: number; height: number; text?: string }[]
  mats?: Record<string, string>
  entries: PackEntry[]
}
const FIELDS = ['code', 'sym_manual', 'group_code', 'category', 'name_vn', 'name_en', 'part_vn', 'part_en', 'material_vn', 'material_en', 'color_hex', 'desc_vn', 'desc_en', 'perf_vn', 'perf_en', 'standards', 'composition', 'composition_en',
  'brand', 'product_code', 'product_name', 'product_url', 'origin', 'qty', 'unit', 'qty_note', 'source', 'status', 'loc_note_vn', 'loc_note_en', 'note_vn', 'note_en', 'sort']
const PAIRS = ['name', 'part', 'material', 'desc', 'perf', 'note', 'loc_note']
const pad = (n: number) => String(n).padStart(3, '0')
const blobOf = async (dataUrl: string) => (await fetch(dataUrl)).blob()

export async function importCatalogPack(file: File, log: (m: string) => void): Promise<string> {
  const data = JSON.parse(await file.text()) as CatalogPack
  if (data.format !== 'dmvl-catalog-pack') throw new Error('Đây không phải gói danh mục của DMVL AI')
  const must = async <T,>(p: PromiseLike<{ data: T; error: any }>): Promise<T> => { const { data: d, error } = await p; if (error) throw new Error(error.message); return d }
  const up = async (path: string, dataUrl: string) => { const { error } = await supabase.storage.from(BUCKET).upload(path, await blobOf(dataUrl), { upsert: true, contentType: 'image/jpeg' }); if (error) throw new Error(error.message) }
  const merge = !!data.project.id
  let pid: string
  const room = new Map<string, string>(), page = new Map<string, string>()
  const have = new Map<string, any>()
  if (merge) {
    const pr = await must(supabase.from('projects').select('id,name').eq('id', data.project.id!).single()) as any
    if (!confirm(`Cập nhật dự án "${pr.name}" theo gói này?\n• Vật liệu cùng mã: chỉ ghi đè các ô có trong gói.\n• Mã mới: thêm vào.\n• Tự sao lưu trước khi cập nhật.`)) throw new Error('Đã huỷ')
    pid = pr.id
    await must(supabase.rpc('create_backup', { p_project: pid, p_label: 'Tự động trước khi nạp gói cập nhật', p_kind: 'auto' }))
    for (const r of await must(supabase.from('rooms').select('id,code').eq('project_id', pid)) as any[]) room.set(r.code, r.id)
    for (const e of await must(supabase.from('entries').select('id,code,en_src').eq('project_id', pid)) as any[]) have.set(e.code, e)
  } else {
    const pr = await must(supabase.from('projects').insert({ name: data.project.name, location: data.project.location ?? null, client: data.project.client ?? null }).select().single()) as any
    pid = pr.id
  }
  for (const [i, r] of (merge ? [] : data.rooms).entries()) {
    const x = await must(supabase.from('rooms').insert({ project_id: pid, code: r.code, name_vn: r.name_vn, name_en: r.name_en ?? null, room_type: r.room_type ?? 'other', sort: i + 1 }).select('id').single()) as any
    room.set(r.key, x.id)
  }
  for (const [i, p] of data.pages.entries()) {
    log(`Đang tải ảnh ${i + 1}/${data.pages.length}…`)
    const base = `${pid}/pages/p${pad(p.page_no)}`
    await up(`${base}.jpg`, p.image); await up(`${base}_t.jpg`, p.thumb ?? p.image)
    const x = await must(supabase.from('pages').insert({ project_id: pid, page_no: p.page_no, image_path: `${base}.jpg`, thumb_path: `${base}_t.jpg`, width: p.width, height: p.height, page_text: p.text ?? null, kind: p.kind, room_id: p.room ? room.get(p.room) ?? null : null }).select('id').single()) as any
    page.set(p.key, x.id)
  }
  const mat = new Map<string, string>()
  for (const [k, u] of Object.entries(data.mats ?? {})) { const path = `${pid}/mat/${k}.jpg`; await up(path, u); mat.set(k, path) }
  for (const [i, e] of data.entries.entries()) {
    log(`Đang nạp vật liệu ${i + 1}/${data.entries.length}…`)
    const old = merge ? have.get(e.code) : null
    const row: Record<string, any> = old ? {} : { project_id: pid, source: 'image', status: 'pending', sort: (merge ? 100 : 0) + i + 1 }
    for (const f of FIELDS) if (e[f] !== undefined) row[f] = e[f]
    // dấu vết dịch: tiếng Anh trong gói là bản dịch đi kèm tiếng Việt → phần đồng bộ song ngữ không dịch lại
    const en_src: Record<string, { vi: string; en: string }> = { ...(old?.en_src ?? {}) }
    for (const p of PAIRS) { if (row[`${p}_vn`] && row[`${p}_en`]) en_src[`${p}_en`] = { vi: row[`${p}_vn`], en: row[`${p}_en`] }; else if (`${p}_vn` in row && !row[`${p}_vn`]) delete en_src[`${p}_en`] }
    row.en_src = en_src
    if (old) for (const p of PAIRS) if (`${p}_vn` in row && !row[`${p}_vn`]) row[`${p}_en`] = null   // VN xoá → EN xoá theo
    // cột KÍ HIỆU VL: mặc định là chính ký hiệu vật liệu (vd LGT-01) nếu gói không ghi
    if (!old && !row.product_code && row.code) { const n = String(row.code).split('-').pop(); row.product_code = `${INTL[row.group_code] ?? row.group_code}-${n}` }
    if (e.mat && mat.get(e.mat)) row.mat_view = { img: mat.get(e.mat), region: null }
    if (e.mat_extra?.length) row.mat_extra = e.mat_extra.filter(k => mat.get(k)).map(k => ({ img: mat.get(k), region: null }))
    const x = old ? (await must(supabase.from('entries').update(row).eq('id', old.id).select('id').single()) as any) : (await must(supabase.from('entries').insert(row).select('id').single()) as any)
    for (const o of old ? [] : e.occ ?? []) {   // vật liệu đã có: giữ nguyên vị trí / vùng khoanh
      await must(supabase.from('occurrences').insert({ entry_id: x.id, room_id: room.get(o.room) ?? null, page_id: o.page && o.bbox ? page.get(o.page) ?? null : null, bbox: o.page && o.bbox ? o.bbox : null, category: e.category ?? null, origin: 'manual' }))
    }
  }
  if (!merge) await must(supabase.from('projects').update({ status: 'analyzed' }).eq('id', pid))
  return pid
}
