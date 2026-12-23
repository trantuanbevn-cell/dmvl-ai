import { bulletOf } from '../lib/spell'
import { useErrHl, HlBackdrop } from './ErrHighlight'
import { syncCellNow } from '../lib/translateEn'
import OpRuleBadge from './OpRuleBadge'
import OpFlagBadge from './OpFlagBadge'
import { syncLibrary } from '../lib/matLibrary'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import LinkCell from './LinkCell'
import { toast } from '../lib/toast'
import { moveRoom, undoMove, type MoveRec } from '../lib/cropMove'
import QuickMergeDialog from './QuickMergeDialog'
import MergePicker from './MergePicker'
import SplitEntryDialog from './SplitEntryDialog'
import SortSectionDialog from './SortSectionDialog'
import { autoBackup } from '../lib/backup'
import { refMap, syncRefs } from '../lib/refSync'
import { saveEntry, linkedWith } from '../lib/entryLink'
import { symOf, vlLines } from '../lib/sections'
import { kindOfGroup } from '../lib/suggestApply'
import { KIND_VN } from '../lib/construction'
import { CATEGORIES, CATEGORY_GROUPS } from '../lib/codes'
import { groupBySection, sectionOf, allSections, sectionTitle, bandTitle, legacyCodes, symbolOf, symbolMap, BANDS, bandKeys, type Lang } from '../lib/sections'
import { locationsOf } from '../lib/locations'
import { shotsAll } from '../lib/shotPick'
import { approveEntries, lockSymbols, unlockedApproved } from '../lib/approve'
import type { ProjectData } from '../lib/useProject'
import type { Entry, Occurrence, Room } from '../lib/types'
import { missingPairs, locateMissingShots } from '../lib/locateShots'
import OccCrop from './OccCrop'
import AddShot from './AddShot'
import RoomShotFallback from './RoomShotFallback'
import GroupPicker from './GroupPicker'
import { changeGroup } from '../lib/entryGroup'
import MatImage from './MatImage'
import { StatusDot } from '../pages/tabs/MaterialView'
import { useAuth } from '../lib/auth'
import SuggestDialog from './SuggestDialog'
import { missingOf, missText } from '../lib/missing'
import { isFinish, refsOf, finishCtx, finishIssues, finishLines, applyFinishFix, dismissFinish } from '../lib/finishCheck'

type K = keyof Entry
/** Ô sửa trực tiếp: lưu khi rời ô */
function Ed({ e, k, area, ph, num, w, miss }: { e: Entry; k: K; area?: boolean; ph?: string; num?: boolean; w?: number; miss?: boolean }) {
  const { canEdit } = useAuth()
  const cur = String((e[k] as any) ?? '')
  const [v, setV] = useState<string>(cur)
  useEffect(() => setV(cur), [cur, k]) // chỉ nạp lại khi giá trị trong DB đổi (không ghi đè khi người khác sửa dòng khác)
  const save = async () => {
    if (String((e[k] as any) ?? '') === v) return
    const val = num ? (v === '' ? null : Number(v)) : v || null
    const patch: Record<string, unknown> = { [k]: val }
    const error = await saveEntry(e, patch)
    if (error) { alert(error.message); return }
    // SONG NGỮ: sửa / xoá tiếng Việt → tiếng Anh dịch lại / xoá theo ngay
    if ((k === 'composition' && 'composition_en' in e) || (String(k).endsWith('_vn') && String(k).replace(/_vn$/, '_en') in e)) syncCellNow(e, String(k), val as string | null).catch(err => toast('Chưa dịch được tiếng Anh: ' + String((err as Error).message ?? err)))
  }
  const dl = String(k).endsWith('_vn') ? 'vn' : String(k).endsWith('_en') ? 'en' : ['product_code', 'color_hex', 'product_url'].includes(String(k)) || num ? 'none' : 'name'
  const common = { value: v, placeholder: ph, 'data-lang': dl, 'data-bullet': bulletOf(String(k)), readOnly: !canEdit, className: miss ? 'miss' : undefined, title: miss ? 'Thiếu thông tin – cần điền' : undefined, onChange: (x: any) => setV(x.target.value), onBlur: save, onClick: (x: any) => x.stopPropagation(), style: w ? { width: w } : undefined }
  const ref = useRef<HTMLTextAreaElement>(null)
  // ô chữ tự giãn cao theo nội dung (và theo độ rộng cột) để thấy ĐỦ chữ, kiểm tra được đúng như bản xuất
  const fit = () => { const t = ref.current; if (!t) return; t.style.height = 'auto'; t.style.height = t.scrollHeight + 2 + 'px' }
  useLayoutEffect(fit, [v])
  useEffect(() => { const t = ref.current; if (!t || typeof ResizeObserver === 'undefined') return; let w = t.clientWidth; const ro = new ResizeObserver(() => { if (t.clientWidth !== w) { w = t.clientWidth; fit() } }); ro.observe(t); return () => ro.disconnect() }, [])
  const hl = useErrHl(e.id, String(k))
  if (num) return <input {...common} type="number" />
  const ta = <textarea {...common} className={[common.className, hl ? 'hl-err' : ''].filter(Boolean).join(' ') || undefined} title={hl ? (hl.why ?? 'Lỗi được chỉ ra ở đây') : common.title} ref={ref} rows={area ? 2 : 1} style={{ ...(common.style ?? {}), overflow: 'hidden', resize: 'none' }} onKeyDown={area ? undefined : (x: any) => { if (x.key === 'Enter') { x.preventDefault(); x.target.blur() } }} />
  // ô tiếng Anh còn chữ nhưng ô tiếng Việt tương ứng trống → bản dịch cũ còn sót: cảnh báo ngay tại ô
  const vk = String(k).endsWith('_en') ? String(k).replace(/_en$/, '_vn') : ''
  const orphan = !!vk && vk in e && !String((e as any)[vk] ?? '').trim() && !!v.trim() && !String(k).startsWith('name')
  if (orphan && !hl) return <span className="hl-wrap">{ta}<span className="hl-why">⚠ Không có tiếng Việt – ô tiếng Anh sẽ tự xoá theo (tiếng Việt là bản gốc: nhập tiếng Việt trước, tiếng Anh tự dịch){canEdit && <a style={{ marginLeft: 6, cursor: 'pointer', textDecoration: 'underline' }} onClick={async x => { x.stopPropagation(); const ns = { ...((e.en_src as any) ?? {}) }; delete ns[k as string]; setV(''); const err = await saveEntry(e, { [k]: null, en_src: ns }); if (err) alert(err.message) }}>Xoá ô EN này</a>}</span></span>
  if (!hl) return ta
  // ô đang có lỗi (mở từ phần kiểm lỗi): tô đỏ đúng đoạn sai ngay trong ô, vẫn sửa trực tiếp được
  return <span className="hl-wrap">{ta}{hl.text && <HlBackdrop target={ref} value={v} hl={hl} />}{hl.why && <span className="hl-why">⚠ {hl.why}</span>}</span>
}
/** Ô mã vật liệu: một vật có thể có NHIỀU mã (mỗi mã một ô). Lưu trong cột product_code, mỗi mã một dòng. */
function CodeList({ e, miss, sym }: { e: Entry; miss?: boolean; sym: string }) {
  const { canEdit } = useAuth()
  const shown = () => { const a = vlLines(e.product_code, sym); return a.length ? a : [''] }
  const hl = useErrHl(e.id, 'product_code'), raw = (e.product_code ?? '').split('\n')
  const [rows, setRows] = useState<string[]>(shown)
  const sig = (e.product_code ?? '') + '|' + sym
  useEffect(() => setRows(shown()), [sig])   // ký hiệu bản vẽ đổi số → ô này tự đổi theo
  const save = async (list: string[]) => {
    const val = list.map(s => s.trim()).filter(Boolean).join('\n') || null
    if ((vlLines(e.product_code, sym).join('\n') || null) === val) return   // chưa sửa gì (chỉ bấm vào rồi thoát) → không ghi
    const error = await saveEntry(e, { product_code: val })
    if (error) alert(error.message)
  }
  return <div className="code-list" onClick={x => x.stopPropagation()}>
    {rows.map((v, i) => <div key={i} className="row gap sm-gap" style={{ flexWrap: 'nowrap' }}>
      <input value={v} placeholder={i === 0 ? 'Mã vật liệu' : 'Mã thêm'} data-lang="none" readOnly={!canEdit} className={(hl && (!hl.text || v.trim() === hl.text.trim() || (raw[i] ?? '').trim() === hl.text.trim())) ? 'hl-err hl-code' : miss && !v ? 'miss' : undefined} title={miss && !v ? 'Thiếu thông tin – cần điền' : undefined}
        onChange={x => setRows(r => r.map((y, j) => (j === i ? x.target.value : y)))} onBlur={() => save(rows)} />
      {canEdit && rows.length > 1 && <a className="loc-x" title="Bỏ mã này" onClick={() => { const n = rows.filter((_, j) => j !== i); setRows(n); save(n) }}>✕</a>}
    </div>)}
    {canEdit && rows[rows.length - 1].trim() !== '' && <button className="btn ghost sm" title="Thêm một mã vật liệu nữa cho hạng mục này (vd đồ rời gồm nhiều vật liệu)" onClick={() => setRows(r => [...r, ''])}>＋ mã</button>}
    {canEdit && rows.length === 1 && rows[0].trim() === '' && <button className="btn ghost sm" title="Thêm mã" onClick={() => setRows(['', ''])}>＋</button>}
  </div>
}
const pair = (k: 'name' | 'material' | 'desc' | 'note' | 'perf' | 'part', lang: Lang): K[] => (lang === 'vn' ? [`${k}_vn`] : lang === 'en' ? [`${k}_en`] : [`${k}_vn`, `${k}_en`]) as K[]
/** Song ngữ + cả hai bản đều ngắn (vd. Tường / Wall) → một dòng "VN / EN"; nội dung dài vẫn xuống dòng */
const shortBi = (e: Entry, base: 'name' | 'part', total: number, lang: Lang) => { const a = String((e as any)[`${base}_vn`] ?? ''), b = String((e as any)[`${base}_en`] ?? ''); return lang === 'both' && !/\n/.test(a + b) && (a + b).length <= total && (a + b).length > 0 }
const roomName = (r: Room, lang: Lang) => (lang === 'en' ? r.name_en || r.name_vn : lang === 'both' && r.name_en && r.name_en !== r.name_vn ? `${r.name_vn} / ${r.name_en}` : r.name_vn)
const flag = (k: K) => (String(k).endsWith('_en') ? 'EN' : String(k).endsWith('_vn') ? 'VN' : '')

// Cột giống bảng danh mục mẫu của công ty (tên và vị trí cột)
const HEAD: Record<Lang, string[]> = {
  vn: ['STT', 'KÍ HIỆU BẢN VẼ', 'KÍ HIỆU VL', 'Hạng mục', 'Vị trí', 'Hình ảnh phối cảnh', 'Thông số kỹ thuật', 'Xuất xứ/ Thương hiệu', 'Hình ảnh vật liệu', 'Ghi chú'],
  en: ['No.', 'DRAWING CODE', 'MATERIAL CODE', 'Item', 'Location', 'Render image', 'Specification', 'Origin / Brand', 'Material image', 'Remarks'],
  both: ['STT / No.', 'KÍ HIỆU BẢN VẼ / DRAWING CODE', 'KÍ HIỆU VL / MATERIAL CODE', 'Hạng mục / Item', 'Vị trí / Location', 'Hình ảnh phối cảnh / Render', 'Thông số kỹ thuật / Specification', 'Xuất xứ/ Thương hiệu / Origin / Brand', 'Hình ảnh vật liệu / Material image', 'Ghi chú / Remarks'],
}
const HW: (number | string)[] = ['3%', '6%', '7%', '7.5%', '12.5%', '8%', '18%', '10%', '9%', '8%']   // tổng = 100% (cột cuối 7.5%) → vừa khung, không phải kéo ngang
export default function RoomSections({ d, room, lang, filter, sel, onPick, onDetail, onRemove, onAdd, only, entryId, focusOcc }: {
  only?: string; entryId?: string; /** vùng khoanh vừa bấm trên ảnh phối cảnh: ảnh crop hiện ra phải đúng vùng này */ focusOcc?: string; d: ProjectData; room: Room | null; lang: Lang; filter: 'all' | 'pending' | 'inferred' | 'missing'; sel: string | null
  onPick: (o: Occurrence) => void; onDetail: (id: string) => void; onRemove: (o: Occurrence) => void
  onAdd: (p: { section_key?: string | null; copy?: string; group: string; category: string; name: string; part_vn?: string | null; parent_id?: string | null; hint?: string }) => void
}) {
  const { canEdit, isAdmin, can } = useAuth()
  // Độ rộng cột kéo được (px), nhớ theo từng chế độ ngôn ngữ; null = mặc định
  const [cw, setCwS] = useState<number[] | null>(() => { try { const j = JSON.parse(localStorage.getItem('dmvl.cw2.' + lang) || 'null'); return Array.isArray(j) && j.length === 11 ? j : null } catch { return null } })
  useEffect(() => { try { const j = JSON.parse(localStorage.getItem('dmvl.cw2.' + lang) || 'null'); setCwS(Array.isArray(j) && j.length === 11 ? j : null) } catch { setCwS(null) } }, [lang])
  const setCw = (v: number[] | null) => { setCwS(v); try { if (v) localStorage.setItem('dmvl.cw2.' + lang, JSON.stringify(v)); else localStorage.removeItem('dmvl.cw2.' + lang) } catch { /* bỏ qua */ } }
  const startResize = (ev: React.MouseEvent, i: number) => {
    ev.preventDefault(); ev.stopPropagation()
    const tr = (ev.currentTarget as HTMLElement).closest('tr'); if (!tr) return
    const base = Array.from(tr.children).map(c => Math.round((c as HTMLElement).getBoundingClientRect().width))
    if (base.length !== 11) return
    const x0 = ev.clientX, T = base.reduce((x, y) => x + y, 0)
    const calc = (cx: number) => { const dx = Math.max(40 - base[i], Math.min(base[i + 1] - 40, cx - x0)); const nx = base.slice(); nx[i] = base[i] + dx; nx[i + 1] = base[i + 1] - dx; return nx.map(w => (w / T) * 100) }
    const mv = (e: MouseEvent) => setCwS(calc(e.clientX))
    const up = (e: MouseEvent) => { window.removeEventListener('mousemove', mv); window.removeEventListener('mouseup', up); setCw(calc(e.clientX)) }
    window.addEventListener('mousemove', mv); window.addEventListener('mouseup', up)
  }
  const [sugE, setSugE] = useState<Entry | null>(null)
  const pageById = useMemo(() => new Map(d.pages.map(p => [p.id, p])), [d.pages])
  const legacy = useMemo(() => legacyCodes(d.entries), [d.entries])
  const symMap = useMemo(() => symbolMap(d.entries), [d.entries])
  // Gộp nhanh: bấm đúp ký hiệu bản vẽ → gõ/dán ký hiệu của vật liệu khác → Enter → hộp xác nhận
  const [symEdit, setSymEdit] = useState<{ id: string; v: string } | null>(null)
  // Sửa ký hiệu bản vẽ bằng tay: chỉ đổi đúng mã đó, các mã trước/sau giữ nguyên số
  const [codeEdit, setCodeEdit] = useState<{ id: string; v: string } | null>(null)
  const dupSym = useMemo(() => { const c = new Map<string, number>(); for (const v of symMap.values()) c.set(v, (c.get(v) ?? 0) + 1); return new Set([...c].filter(([, k]) => k > 1).map(([v]) => v)) }, [symMap])
  const saveSym = async (e: Entry, v: string | null) => {
    const err = await saveEntry(e, { sym_manual: v && v.trim() ? v.trim().toUpperCase() : null })
    setCodeEdit(null)
    if (err) alert(err.message + (/sym_manual/.test(err.message) ? '\n\nCần chạy câu lệnh SQL thêm cột sym_manual trong Supabase trước.' : ''))
    else d.reload()
  }
  const [qm, setQm] = useState<{ src: Entry; tgt: Entry } | null>(null)
  const [pickSrc, setPickSrc] = useState<Entry | null>(null)
  const [splitSrc, setSplitSrc] = useState<Entry | null>(null)
  const [sortSec, setSortSec] = useState<{ title: string; key: string; items: Entry[] } | null>(null)
  /** Áp thứ tự đã sắp cho từng nhóm mã: các mã của mục chiếm lại đúng các “ô” cũ trong dãy mã của nhóm (mã ngoài mục/đã ẩn giữ nguyên chỗ) */
  const applySorted = async (sorted: Entry[]) => {
    if (d.project) await autoBackup(d.project, 'Tự động trước khi sắp xếp thứ tự vật liệu', { minGapMs: 10 * 60_000 })
    const num = (c: string) => parseInt(c.replace(/\D/g, '') || '0', 10)
    const lists: Entry[][] = []
    for (const g of [...new Set(sorted.map(e => e.group_code))]) {
      const mine = sorted.filter(e => e.group_code === g), ids = new Set(mine.map(e => e.id))
      const full = d.entries.filter(x => x.group_code === g).sort((a, b) => num(a.code) - num(b.code) || a.code.localeCompare(b.code))
      let k = 0
      lists.push(full.map(x => (ids.has(x.id) ? mine[k++] : x)))
    }
    await applyOrder(lists)
    toast('Đã sắp xếp lại thứ tự', 'ok')
  }
  // Chép / dán nhanh thông số: chép nội dung mô tả, vật liệu, hãng, xuất xứ… của một mã rồi dán sang mã khác (không chép mã SP, link, ảnh, màu, SL)
  const SPEC_KEYS = ['name_vn', 'name_en', 'part_vn', 'part_en', 'material_vn', 'material_en', 'desc_vn', 'desc_en', 'perf_vn', 'perf_en', 'standards', 'composition', 'composition_en', 'brand', 'origin'] as const
  type Clip = { col: string; id: string; sym: string; data: Record<string, unknown> }
  const [clip, setClip] = useState<Clip | null>(() => { try { const c = JSON.parse(sessionStorage.getItem('dmvl-spec-clip') ?? 'null'); return c ? { col: 'spec', ...c } : null } catch { return null } })
  const COLS: Record<string, { label: string; keys: readonly string[] }> = {
    spec: { label: 'thông số', keys: SPEC_KEYS },
    vl: { label: 'mã vật liệu', keys: ['product_code'] },
    brand: { label: 'xuất xứ / thương hiệu', keys: ['origin', 'brand'] },
    mat: { label: 'hình ảnh vật liệu + link', keys: ['product_name', 'product_url', 'product_image_url', 'mat_view', 'mat_extra'] },
    note: { label: 'ghi chú', keys: ['note_vn', 'note_en'] },
    loc: { label: 'vị trí phòng + hình phối cảnh', keys: [] },
  }
  const copyCol = (e: Entry, col: string) => {
    const data: Record<string, unknown> = {}
    if (col === 'loc') data.rooms = [...new Set(d.occ.filter(o => o.entry_id === e.id && o.room_id).map(o => o.room_id as string))]
    else for (const k of COLS[col].keys) data[k] = (e as unknown as Record<string, unknown>)[k] ?? null
    const c: Clip = { col, id: e.id, sym: symMap.get(e.id) ?? e.code, data }; setClip(c); try { sessionStorage.setItem('dmvl-spec-clip', JSON.stringify(c)) } catch { /* bỏ qua */ }
    toast(`Đã chép ${COLS[col].label} của ${c.sym}. Bấm “Dán” ở dòng khác để áp dụng.`, 'ok')
  }
  const copySpec = (e: Entry) => copyCol(e, 'spec')
  const pasteCol = async (e: Entry, col: string) => {
    if (!clip || clip.col !== col || clip.id === e.id) return
    const sym = symMap.get(e.id) ?? e.code
    if (col === 'loc') {
      const all = clip.data.rooms as string[]
      const rooms = all.filter(r => !d.occ.some(o => o.entry_id === e.id && o.room_id === r))
      // phòng ĐÃ có ở mã đích nhưng chưa có hình phối cảnh (hoặc thiếu vùng khoanh mà mã nguồn có) → chép thêm các vùng khoanh còn thiếu
      const sameBox = (a: { page_id: string | null; bbox: number[] | null }, b: { page_id: string | null; bbox: number[] | null }) => a.page_id === b.page_id && JSON.stringify(a.bbox) === JSON.stringify(b.bbox)
      const crops = all.filter(r => !rooms.includes(r)).flatMap(r => d.occ.filter(o => o.entry_id === clip.id && o.room_id === r && o.bbox && !d.occ.some(t => t.entry_id === e.id && t.room_id === r && sameBox(t, o))))
      if (!rooms.length && !crops.length) { toast(`${sym} đã có đủ các phòng và hình phối cảnh của ${clip.sym}.`); return }
      if (!confirm(`Dán vị trí + hình phối cảnh của ${clip.sym} vào ${sym}: ${[rooms.length ? `thêm ${rooms.length} phòng` : '', crops.length ? `thêm ${crops.length} hình phối cảnh vào phòng đã có` : ''].filter(Boolean).join(', ')}? ${clip.sym} giữ nguyên.`)) return
      const recs: MoveRec[] = []
      try {
        for (const r of rooms) recs.push(await moveRoom(d.occ, clip.id, r, e, true))
        if (crops.length) {
          const rec: MoveRec = { label: 'Chép hình phối cảnh', moved: [], removed: [], inserted: [] }
          const cat = d.occ.find(x => x.entry_id === e.id && x.category)?.category ?? e.category ?? crops[0].category ?? 'decor'
          for (const o of crops) { const { data, error } = await supabase.from('occurrences').insert({ entry_id: e.id, room_id: o.room_id, page_id: o.page_id, bbox: o.bbox, view: o.view, qty: null, confidence: o.confidence, category: cat, origin: 'manual' }).select('id'); if (error) throw new Error(error.message); if (data?.[0]) rec.inserted.push(data[0].id) }
          // ô phòng “trống” (chưa khoanh) ở các phòng vừa có hình → bỏ, để không còn báo “chưa khoanh”
          for (const b of d.occ.filter(t => t.entry_id === e.id && !t.bbox && crops.some(o => o.room_id === t.room_id))) { const { error } = await supabase.from('occurrences').delete().eq('id', b.id); if (!error) rec.removed.push(b as unknown as Record<string, unknown>) }
          recs.push(rec)
        }
      } catch (err) { toast(String((err as Error).message ?? err)); d.reload(); return }
      await d.reload()
      toast(`Đã dán vào ${sym}: ${rooms.length} phòng mới, ${crops.length} hình phối cảnh`, 'ok', { label: '↶ Hoàn tác', run: async () => { for (const r of recs) await undoMove(r); toast('Đã hoàn tác', 'ok'); d.reload() } })
      return
    }
    if (!confirm(`Dán ${COLS[col].label} của ${clip.sym} vào ${sym}? Nội dung cột này của ${sym} sẽ được thay; các cột khác giữ nguyên.`)) return
    const old: Record<string, unknown> = {}; for (const k of COLS[col].keys) old[k] = (e as unknown as Record<string, unknown>)[k] ?? null
    const err = await saveEntry(e, clip.data)
    if (err) { toast(err.message); return }
    await d.reload()
    toast(`Đã dán ${COLS[col].label} của ${clip.sym} vào ${sym}`, 'ok', { label: '↶ Hoàn tác', run: async () => { await saveEntry(e, old); toast('Đã hoàn tác', 'ok'); d.reload() } })
  }
  const pasteSpec = (e: Entry) => pasteCol(e, 'spec')
  /** nút Chép / Dán ở cuối mỗi ô (mọi cột) */
  const cbar = (e: Entry, col: string) => canEdit ? <div className="no-export" style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 6 }}><button className="btn sm" title={`Chép ${COLS[col].label} của mã này để dán sang mã khác`} onClick={ev => { ev.stopPropagation(); copyCol(e, col) }}><b>⧉</b> Chép ô này</button>{clip && clip.col === col && clip.id !== e.id && <button className="btn sm primary" title={`Dán ${COLS[col].label} đã chép từ ${clip.sym}`} onClick={ev => { ev.stopPropagation(); void pasteCol(e, col) }}><b>⎘</b> Dán từ {clip.sym}</button>}</div> : null
  const startMerge = (src: Entry, text: string) => {
    setSymEdit(null)
    const k = text.trim().toUpperCase().replace(/\s+/g, ''); if (!k) return
    const tgt = d.entries.filter(x => x.id !== src.id && x.status !== 'rejected').find(x => (symMap.get(x.id) ?? '').toUpperCase() === k) ?? d.entries.filter(x => x.id !== src.id && x.status !== 'rejected').find(x => x.code.toUpperCase() === k)
    if (symMap.get(src.id)?.toUpperCase() === k) return
    if (!tgt) { toast(`Không có vật liệu nào mang ký hiệu “${text.trim()}”. Gõ đúng ký hiệu bản vẽ, vd WP-03.`); return }
    setQm({ src, tgt })
  }
  const fctx = useMemo(() => finishCtx(d, x => symMap.get(x.id) ?? x.code), [d.entries, d.occ, d.rooms, symMap]) // eslint-disable-line
  const occ = room ? d.occ.filter(o => o.room_id === room.id) : d.occ
  const ids = [...new Set(occ.map(o => o.entry_id))]
  let ents = d.entries.filter(e => (room ? ids.includes(e.id) : true) && e.status !== 'rejected')
  if (only) ents = ents.filter(e => sectionOf(e).key === only)
  if (entryId) ents = ents.filter(e => e.id === entryId)
  if (filter === 'pending') ents = ents.filter(e => e.status === 'pending' || e.status === 'review')
  if (filter === 'inferred') ents = ents.filter(e => e.source === 'inferred')
  if (filter === 'missing') ents = ents.filter(e => missingOf(e, lang).length)
  const secs = groupBySection(ents)
  const quick = async (e: Entry, status: Entry['status'], ev: React.MouseEvent) => {
    ev.stopPropagation()
    // Duyệt = khoá luôn ký hiệu bản vẽ (hồ sơ đã gửi đi thì ký hiệu không được nhảy nữa)
    const err = status === 'approved' ? await approveEntries([e.id], d.entries) : (await supabase.from('entries').update({ status }).eq('id', e.id)).error
    if (err) alert(err.message)
    if (status === 'approved') syncLibrary(e.project_id, [{ ...e, status }])
    d.reload()
  }
  /** Xoá hạng mục: nếu mã còn dùng ở phòng khác thì chỉ bỏ khỏi phòng này, ngược lại xoá hẳn mã */
  const del = async (e: Entry) => {
    const others = room ? [...new Set(d.occ.filter(o => o.entry_id === e.id && o.room_id && o.room_id !== room.id).map(o => o.room_id!))] : []
    if (room && others.length) {
      if (!confirm(`${symOf(d.entries, e)} ${e.name_vn} còn dùng ở ${others.length} phòng khác → chỉ bỏ khỏi phòng ${room.code}. Tiếp tục?`)) return
      await supabase.from('occurrences').delete().eq('entry_id', e.id).eq('room_id', room.id)
    } else {
      if (!confirm(`Xoá hẳn ${symOf(d.entries, e)} ${e.name_vn}? Không hoàn tác được.`)) return
      await supabase.from('entries').update({ parent_id: null }).eq('parent_id', e.id)
      await supabase.from('occurrences').delete().eq('entry_id', e.id)
      const { error } = await supabase.from('entries').delete().eq('id', e.id)
      if (error) { alert(error.message); return }
    }
    d.reload()
  }
  const [shotFor, setShotFor] = useState<Entry | null>(null)
  const [dropId, setDropId] = useState<string | null>(null)
  const [entDrop, setEntDrop] = useState<{ id: string; after: boolean } | null>(null)
  /** Đổi thứ tự vật liệu trong nhóm mã (kéo thả hoặc ▲▼): các mã CT-01, CT-02… được gán lại theo thứ tự mới, nội dung giữ nguyên */
  const reorder = async (e: Entry, target: Entry, after: boolean) => {
    if (e.id === target.id) return
    if (e.group_code !== target.group_code) { toast('Chỉ đổi thứ tự được trong cùng nhóm mã (' + e.group_code + ').'); return }
    const num = (c: string) => parseInt(c.replace(/\D/g, '') || '0', 10)
    const list = d.entries.filter(x => x.group_code === e.group_code && x.id !== e.id).sort((a, b) => num(a.code) - num(b.code) || a.code.localeCompare(b.code))
    const at = list.findIndex(x => x.id === target.id); if (at < 0) return
    list.splice(at + (after ? 1 : 0), 0, e)
    await applyOrder([list])
  }
  /** Gán lại thứ tự cho một hay nhiều nhóm mã (mỗi phần tử = toàn bộ mã của một nhóm theo thứ tự mới), rồi đồng bộ mọi ô chữ nhắc tới ký hiệu (một lượt duy nhất) */
  const applyOrder = async (lists: Entry[][]) => {
    const num = (c: string) => parseInt(c.replace(/\D/g, '') || '0', 10)
    for (const list of lists) {
      const { error } = await supabase.rpc('reorder_entries', { p_ids: list.map(x => x.id) })
      if (error) { alert('Không đổi được thứ tự: ' + error.message); return }
    }
    // ĐỒNG BỘ: mã/ký hiệu của cả nhóm vừa hoán đổi → mọi ô chữ trong dự án đang nhắc ký hiệu cũ (mô tả, cấu tạo, mã vật liệu, ghi chú…) đổi sang ký hiệu mới của đúng vật liệu đó
    const newCode = new Map<string, string>()
    for (const list of lists) { const codes = list.map(x => x.code).sort((a, b) => num(a) - num(b) || a.localeCompare(b)); list.forEach((x, i) => newCode.set(x.id, codes[i])) }
    const after = d.entries.map(x => (newCode.has(x.id) ? { ...x, code: newCode.get(x.id)! } : x))
    const changedCode = new Map([...newCode].filter(([id, c]) => d.entries.find(x => x.id === id)?.code !== c))
    try {
      const r = await syncRefs(d.entries, refMap(d.entries, after), changedCode)
      if (r.fields) toast(`Đã cập nhật ${r.fields} ô nhắc tới ký hiệu cũ (${r.entries} vật liệu) để khớp thứ tự mới`, 'ok')
    } catch (er) { alert('Đã đổi thứ tự nhưng chưa đồng bộ hết các ô nhắc tới ký hiệu: ' + (er as Error).message + '\nHãy chạy lại sắp xếp hoặc báo mình kiểm tra.') }
    d.reload()
  }
  /** Kéo ảnh phối cảnh từ một vật liệu sang vật liệu khác (giữ Ctrl/Alt để sao chép thay vì chuyển) */
  /** Kéo cả một phòng (vị trí + mọi hình khoanh của mã trong phòng đó) sang vật liệu khác; các bảng khác đọc cùng dữ liệu nên tự đồng bộ */
  const moveRoomTo = async (srcId: string, roomId: string, target: Entry, copy: boolean) => {
    if (srcId === target.id) return
    const rm = d.rooms.find(r => r.id === roomId), src = d.entries.find(x => x.id === srcId)
    try {
      const rec = await moveRoom(d.occ, srcId, roomId, target, copy)
      toast(`${copy ? 'Đã sao chép' : 'Đã chuyển'} phòng ${rm?.code ?? ''} ${rm?.name_vn ?? ''} từ ${src?.code ?? ''} sang ${target.code}`, 'ok', { label: '↶ Hoàn tác', run: async () => { await undoMove(rec); toast('Đã hoàn tác', 'ok'); d.reload() } })
    } catch (er) { alert((er as Error).message) }
    d.reload()
  }
  const moveShot = async (occId: string, target: Entry, copy: boolean, onlyOne = false) => {
    const o = d.occ.find(x => x.id === occId)
    if (!o || o.entry_id === target.id) return
    if (o.room_id && !onlyOne) return moveRoomTo(o.entry_id, o.room_id, target, copy)   // mặc định kéo ảnh = kéo cả phòng đó (giữ Shift = chỉ riêng hình này)
    const cat = d.occ.find(x => x.entry_id === target.id)?.category ?? target.category ?? o.category ?? 'decor'
    if (copy) {
      const { error } = await supabase.from('occurrences').insert({ entry_id: target.id, room_id: o.room_id, page_id: o.page_id, bbox: o.bbox, view: o.view, qty: null, confidence: o.confidence, category: cat, origin: 'manual' })
      if (error) { alert(error.message); return }
    } else {
      const { error } = await supabase.from('occurrences').update({ entry_id: target.id, category: cat, origin: 'manual' }).eq('id', occId)
      if (error) { alert(error.message); return }
      // mã cũ không còn ảnh nào trong phòng này → vẫn giữ vị trí phòng (xoá bằng ✕ ở cột Vị trí nếu sai)
      const left = d.occ.some(x => x.id !== occId && x.entry_id === o.entry_id && x.room_id === o.room_id)
      if (!left && o.room_id) await supabase.from('occurrences').insert({ entry_id: o.entry_id, room_id: o.room_id, origin: 'manual', category: o.category })
    }
    toast(copy ? 'Đã sao chép ảnh sang ' + target.code : 'Đã chuyển ảnh sang ' + target.code, 'ok')
    d.reload()
  }
  const [shotRoom, setShotRoom] = useState<string | null>(null)
  const [noteTxt, setNoteTxt] = useState('')
  const [scanning, setScanning] = useState<string | null>(null)
  const [shotNote, setShotNote] = useState<Occurrence | null>(null)
  const delShot = async (o: Occurrence) => {
    const sameRoom = d.occ.filter(x => x.entry_id === o.entry_id && x.room_id === o.room_id)
    const room = d.rooms.find(r => r.id === o.room_id)
    const last = sameRoom.length <= 1 && !!room
    if (!confirm(last ? `Xoá hình phối cảnh này? Đây là hình cuối của phòng ${room!.code} nên vị trí phòng ${room!.code} cũng bị bỏ khỏi vật liệu.` : 'Xoá hình phối cảnh này khỏi vật liệu?')) return
    // hình + vị trí phòng đi cùng nhau: xoá hình cuối thì bỏ luôn phòng (và ngược lại ✕ ở cột Vị trí bỏ cả hình của phòng)
    const { error } = await supabase.from('occurrences').delete().eq('id', o.id)
    if (error) { alert(error.message); return }
    d.reload()
  }
  const addLoc = async (e: Entry, roomId: string) => {
    if (!roomId) return
    const cat = d.occ.find(o => o.entry_id === e.id)?.category ?? e.category ?? 'decor'
    const { error } = await supabase.from('occurrences').insert({ entry_id: e.id, room_id: roomId, category: cat, origin: 'manual' })
    if (error) { alert(error.message); return }
    await d.reload()
    const room = d.rooms.find(r => r.id === roomId)
    if (!room || !d.project) return
    const hasPages = d.pages.some(p => p.room_id === roomId && (p.kind === 'render' || p.kind === 'plan'))
    if (!hasPages) { toast(`Đã thêm ${room.code}. Phòng này chưa có trang phối cảnh nên chưa có ảnh – bấm “＋ ảnh” khi có.`); return }
    if (!isAdmin) { toast(`Đã thêm vị trí ${room.code}. Bấm “＋ ảnh” để khoanh hình tay (chỉ quản trị viên mới chạy được AI).`); return }
    // CHỈ khoanh cho đúng vật liệu này ở phòng này: không rà cả phòng, không tạo mã/vị trí mới ở các bảng khác
    if (!confirm(`Đã thêm vị trí ${room.code} ${room.name_vn}.\n\nĐể AI tìm riêng ${e.name_vn} trong phối cảnh phòng này và khoanh ảnh? (chỉ ghi vào ô vật liệu này; không thêm mã mới, không đụng các bảng khác; có sao lưu trước)\n\nBấm Huỷ = tự khoanh tay bằng “＋ ảnh”.`)) { setShotRoom(roomId); setShotFor(e); return }
    setScanning(room.code)
    try {
      const rep = await locateMissingShots(d, { entryIds: [e.id], roomIds: [roomId] }, () => {})
      if (rep.updated.length) toast(`AI đã khoanh ${e.name_vn} trong ${room.code}.`, 'ok')
      else { toast(`AI không thấy hoặc không chắc ${e.name_vn} trong ${room.code}. Hãy khoanh tay bằng “＋ ảnh”.`); setShotRoom(roomId); setShotFor(e) }
    } catch (er) { toast('AI khoanh lỗi: ' + String((er as Error).message ?? er)); setShotRoom(roomId); setShotFor(e) }
    setScanning(null); d.reload()
  }
  /** Rà lần lượt các phòng chưa có ảnh của vật liệu này bằng AI (mỗi phòng 1 lượt phân tích) */
  /** AI an toàn: chỉ bổ sung ảnh khoanh còn thiếu vào vị trí đã có – không tạo mới, không đổi/xoá gì (có sao lưu trước) */
  const scanMissing = async (e: Entry, roomIds: string[]) => {
    if (!d.project) return
    const n = missingPairs(d, { entryIds: [e.id], roomIds }).length
    if (!n) { toast('Không có phòng nào đủ điều kiện (cần có trang phối cảnh).'); return }
    if (!confirm(`AI sẽ nhìn phối cảnh của ${n} phòng để tìm ${e.name_vn} và bổ sung ảnh khoanh.\n• Chỉ thêm ảnh vào vị trí ĐÃ CÓ; không tạo mã/vị trí mới, không đổi hay xoá gì.\n• Không chắc thì bỏ qua.\n• Tự sao lưu trước khi chạy.`)) return
    setScanning(e.code)
    try {
      const rep = await locateMissingShots(d, { entryIds: [e.id], roomIds }, () => {})
      toast(`Đã bổ sung ${rep.updated.length}/${n} ảnh khoanh.${rep.updated.length < n ? ' Phần còn lại AI không thấy/không chắc – khoanh tay nếu cần.' : ''}`, rep.updated.length ? 'ok' : undefined)
    } catch (er) { toast(String((er as Error).message ?? er)) }
    setScanning(null)
  }
  /** Ghi chú cho hình: vd “Phối cảnh gốc: thảm – đã đổi sang sàn vinyl” (hình giữ nguyên, người xem hiểu ngữ cảnh) */
  const setNote = async (o: Occurrence, text: string | null) => {
    const { error } = await supabase.from('occurrences').update({ note: text || null, origin: 'manual' }).eq('id', o.id)
    if (error) alert(error.message); else d.reload()
  }
  /** Phòng thật = bỏ các dòng giả “Tất cả các khu vực…” */
  const realRooms = () => d.rooms.filter(r => !/^\s*tất cả/i.test(r.name_vn ?? ''))
  /** Gắn vật liệu vào MỌI phòng (vd sơn trắng): tạo vị trí cho từng phòng chưa có → đồng bộ với bảng tổng hợp, xuất file… */
  const addAllLoc = async (e: Entry) => {
    const have = new Set(d.occ.filter(o => o.entry_id === e.id).map(o => o.room_id))
    const todo = realRooms().filter(r => !have.has(r.id))
    if (!todo.length) return
    if (!confirm(`Gắn ${symOf(d.entries, e)} ${e.name_vn} vào ${todo.length} phòng còn lại (tất cả ${realRooms().length} phòng của dự án)?\nPhòng thêm sau này cần gắn lại bằng cách chọn “Tất cả các phòng” lần nữa.`)) return
    const cat = d.occ.find(o => o.entry_id === e.id)?.category ?? e.category ?? 'decor'
    const { error } = await supabase.from('occurrences').insert(todo.map(r => ({ entry_id: e.id, room_id: r.id, category: cat, origin: 'manual' })))
    if (error) { alert(error.message); return }
    toast(`Đã gắn vào ${todo.length} phòng.`, 'ok'); d.reload()
  }
  const delAllLoc = async (e: Entry) => {
    const ids = realRooms().map(r => r.id)
    if (!confirm(`Bỏ ${symOf(d.entries, e)} ${e.name_vn} khỏi tất cả ${ids.length} phòng? (hình phối cảnh của các phòng cũng bị bỏ)`)) return
    await supabase.from('occurrences').delete().eq('entry_id', e.id).in('room_id', ids); d.reload()
  }
  const delLoc = async (e: Entry, r: Room) => {
    if (!confirm(`Bỏ ${symOf(d.entries, e)} ${e.name_vn} khỏi phòng ${r.code} ${r.name_vn}? (hình phối cảnh của phòng này cũng bị bỏ)`)) return
    await supabase.from('occurrences').delete().eq('entry_id', e.id).eq('room_id', r.id); d.reload()
  }
  /** Đổi hạng mục = chuyển sang tab (nhóm vật liệu) khác: đổi nhóm mã + đánh lại mã → tự sang tab mới. Danh sách lấy từ chính các tab nên luôn khớp (kể cả tên đã đổi). */
  const SEC_CAT: Record<string, string> = { floor: 'floor', skirting: 'base', ceiling: 'ceiling', door: 'door', curtain: 'window', joinery: 'joinery', loose: 'loose', lighting: 'lighting', sanitary: 'sanitary', equipment: 'equipment', decor: 'decor', art: 'artwork', sign: 'signage', mep: 'mep' }
  const setSection = async (e: Entry, os: Occurrence[], key: string) => {
    const sec = allSections().find(x => x.key === key); if (!sec || sectionOf(e).key === key) return
    const cur = os[0]?.category ?? e.category ?? 'decor'
    const category = SEC_CAT[key] ?? (key === 'wood' && cur === 'floor' ? 'joinery' : cur)
    if (os.length && category !== cur) await supabase.from('occurrences').update({ category }).in('id', os.map(o => o.id))
    const patch: Record<string, unknown> = { category, section_key: sec.custom ? sec.key : null }
    if (!sec.groups.includes(e.group_code)) {
      const g = sec.groups[0]
      const max = d.entries.filter(x => x.group_code === g).reduce((m, x) => Math.max(m, parseInt(x.code.split('-').pop() ?? '0', 10) || 0), 0)
      patch.group_code = g; patch.code = `${g}-${String(max + 1).padStart(2, '0')}`
    }
    const { error } = await supabase.from('entries').update(patch).eq('id', e.id)
    if (error) alert(error.message)
    d.reload()
  }
  let lastBand = '', n = 0
  if (!secs.length) return <div className="muted small" style={{ padding: 12 }}>Chưa có hạng mục nào{filter !== 'all' ? ' khớp bộ lọc' : ''}.</div>
  return (
    <div className="sec-wrap">
      {canEdit && (() => { const u = unlockedApproved(d.entries); return u.length ? <div className="lock-bar">🔒 <b>{u.length} mã đã duyệt chưa khoá ký hiệu</b> – các mã này vẫn bị đánh số lại khi thêm/bớt vật liệu khác.
        <button className="btn sm" style={{ marginLeft: 8 }} onClick={async () => { if (!confirm(`Khoá ký hiệu hiện tại cho ${u.length} mã đã duyệt?\n\nSau khi khoá, thêm vật liệu mới vào cùng nhóm sẽ KHÔNG làm nhảy số của các mã này nữa.`)) return; const er = await lockSymbols(u, d.entries); if (er) alert(er.message); else d.reload() }}>Khoá ký hiệu {u.length} mã</button></div> : null })()}
      {qm && <QuickMergeDialog d={d} src={qm.src} tgt={qm.tgt} onClose={() => setQm(null)} />}
      {sortSec && <SortSectionDialog d={d} title={sortSec.title} sectionKey={sortSec.key} items={sortSec.items} onClose={() => setSortSec(null)} onApply={applySorted} />}
      {splitSrc && <SplitEntryDialog d={d} src={splitSrc} onClose={() => setSplitSrc(null)} />}
      {pickSrc && <MergePicker d={d} src={pickSrc} symMap={symMap} onClose={() => setPickSrc(null)} onPick={tgt => { setQm({ src: pickSrc, tgt }); setPickSrc(null) }} />}
      {sugE && <SuggestDialog d={d} entry={sugE} occId={focusOcc && d.occ.find(x => x.id === focusOcc)?.entry_id === sugE.id ? focusOcc : undefined} onClose={() => setSugE(null)} />}
      {secs.map(({ section, items }) => {
        const bandRow = section.band !== lastBand ? section.band : null; lastBand = section.band
        return (
          <div key={section.key}>
            {bandRow && <div className={'band band-' + bandRow}>{bandTitle(bandRow, lang)}</div>}
            <div className="sec-title">{sectionTitle(section, lang)} <span className="cnt">{items.length}</span>{(() => { const n = items.filter(e => missingOf(e, lang).length).length; return n ? <span className="cnt miss-cnt" title="Số dòng còn thiếu thông tin">⚠ {n} dòng thiếu</span> : <span className="cnt ok-cnt">✓ đủ thông tin</span> })()}
              {canEdit && items.length >= 3 && <button className="btn sm" style={{ marginLeft: 'auto' }} title="Sắp xếp thứ tự các mã trong mục này: theo loại đồ (sofa, armchair, ghế bar…), theo phòng hoặc theo tên" onClick={() => setSortSec({ title: section.vn, key: section.key, items })}>⇅ Sắp xếp</button>}
              {canEdit && <button className="btn sm add-sib" style={{ marginLeft: canEdit && items.length >= 3 ? 8 : 'auto' }} title="Thêm vật liệu khác vào mục này (vd màu sơn thứ 2)" onClick={() => { const f = items[0]; onAdd({ section_key: f.section_key, group: f.group_code, category: f.category ?? 'decor', name: f.name_vn, part_vn: f.part_vn, parent_id: f.parent_id, hint: `Thêm vật liệu nhận diện thiếu trong mục “${sectionTitle(section, lang)}”.` }) }}>＋ Thêm vật liệu</button>}</div>
            <table className="sec-table">
              <thead><tr>{[...HEAD[lang], ''].map((t, i) => <th key={i} style={{ width: cw ? cw[i] + '%' : (i < 10 ? HW[i] : '10.5%') }}>{t}{i < 10 && <span className="col-rs" title="Kéo để đổi độ rộng cột (bấm đúp = về mặc định)" onMouseDown={ev => startResize(ev, i)} onDoubleClick={() => setCw(null)} onClick={ev => ev.stopPropagation()} />}</th>)}</tr></thead>
              <tbody>{items.map(e => {
                const os = occ.filter(o => o.entry_id === e.id)
                const locs = locationsOf(e.id, d.occ, d.rooms, d.pages)
                // Ảnh khoanh: dùng CHUNG hàm với bản xuất (src/lib/shotPick.ts) để file Excel/PDF ra đúng ảnh đang thấy ở đây
                const withImg = os.filter(o => o.bbox && (o.page_id || o.view?.img))
                const shots = shotsAll(e.id, d.occ, d.rooms, d.pages, focusOcc)
                // Bảng ngoài chỉ để 3 ảnh đại diện; đủ ảnh xem ở khung chi tiết khi bấm vào dòng
                const shown = shots.slice(0, 3)
                const missRooms = locs.filter(l => !shots.some(o => o.room_id === l.room.id))
                const cat = os[0]?.category ?? e.category ?? 'decor'
                const ms = missingOf(e, lang), mk = new Set<string>(ms.map(m => String(m.key)))
                const M = (k: K) => mk.has(String(k))
                n++
                return (
                  <tr key={e.id} data-eid={e.id} data-code={e.code} onDragOver={ev => { if (canEdit && ev.dataTransfer.types.includes('text/dmvl-ent')) { ev.preventDefault(); const r = ev.currentTarget.getBoundingClientRect(), after = ev.clientY > r.top + r.height / 2; if (entDrop?.id !== e.id || entDrop.after !== after) setEntDrop({ id: e.id, after }); return } if (canEdit && (ev.dataTransfer.types.includes('text/dmvl-occ') || ev.dataTransfer.types.includes('text/dmvl-room'))) { ev.preventDefault(); ev.dataTransfer.dropEffect = ev.ctrlKey || ev.altKey ? 'copy' : 'move'; if (dropId !== e.id) setDropId(e.id) } }} onDragLeave={ev => { if (!ev.currentTarget.contains(ev.relatedTarget as Node)) { setDropId(x => (x === e.id ? null : x)); setEntDrop(x => (x?.id === e.id ? null : x)) } }} onDrop={ev => { const eid = ev.dataTransfer.getData('text/dmvl-ent'); if (eid) { ev.preventDefault(); const dr = entDrop; setEntDrop(null); const src = d.entries.find(x => x.id === eid); if (src) reorder(src, e, !!dr?.after); return } const rr = ev.dataTransfer.getData('text/dmvl-room'); if (rr) { ev.preventDefault(); setDropId(null); const [sid, rid] = rr.split('|'); moveRoomTo(sid, rid, e, ev.ctrlKey || ev.altKey); return } const id = ev.dataTransfer.getData('text/dmvl-occ'); setDropId(null); if (id) { ev.preventDefault(); moveShot(id, e, ev.ctrlKey || ev.altKey, ev.shiftKey) } }} className={(dropId === e.id ? 'drop-ok ' : '') + (entDrop?.id === e.id ? (entDrop.after ? 'ent-after ' : 'ent-before ') : '') + (ms.length ? 'has-miss ' : '') + (e.changed_at ? 'chg ' : '') + 'st-' + e.status + (e.id === sel ? ' sel' : '') + ' src-row-' + e.source} onClick={() => os[0] && onPick(os[0])}>
                    <td className="c-stt">{n}{canEdit && <div className="ent-mv"><span className="ent-grip" draggable title="Kéo lên/xuống để đổi thứ tự (ký hiệu CT-01, CT-02… tự đánh lại)" onClick={ev => ev.stopPropagation()} onDragStart={ev => { ev.dataTransfer.setData('text/dmvl-ent', e.id); ev.dataTransfer.effectAllowed = 'move'; const tr = ev.currentTarget.closest('tr'); if (tr) ev.dataTransfer.setDragImage(tr, 20, 20) }} onDragEnd={() => setEntDrop(null)}>⠿</span>
                      <a title="Lên một vị trí" onClick={ev => { ev.stopPropagation(); const p = items.slice(0, items.indexOf(e)).reverse().find(x => x.group_code === e.group_code); if (p) reorder(e, p, false) }}>▲</a><a title="Xuống một vị trí" onClick={ev => { ev.stopPropagation(); const q = items.slice(items.indexOf(e) + 1).find(x => x.group_code === e.group_code); if (q) reorder(e, q, true) }}>▼</a></div>}</td>
                    <td className="c-code">{symEdit?.id === e.id ? <input autoFocus className="sym-in" value={symEdit.v} placeholder="Gõ ký hiệu VL đích, vd WP-03" onClick={x => x.stopPropagation()} onChange={x => setSymEdit({ id: e.id, v: x.target.value })} onBlur={() => setSymEdit(null)} onKeyDown={x => { if (x.key === 'Enter') { x.preventDefault(); startMerge(e, symEdit.v) } if (x.key === 'Escape') setSymEdit(null) }} onPaste={x => { x.stopPropagation() }} /> : <b onDoubleClick={canEdit ? ev => { ev.stopPropagation(); setSymEdit({ id: e.id, v: '' }) } : undefined} data-tip="Bấm đúp để gộp nhanh vào vật liệu khác" style={canEdit ? { cursor: 'text' } : undefined} className={e.spec_stale && kindOfGroup(e.group_code) !== e.spec_stale ? 'miss-txt' : undefined} title={e.spec_stale && kindOfGroup(e.group_code) !== e.spec_stale ? (e.spec_stale === 'incomplete' ? 'Cấu tạo chưa tích đủ nên chưa phân loại được – hãy bổ sung' : 'Đã đổi sang ' + (KIND_VN[e.spec_stale] ?? e.spec_stale) + ' – ký hiệu bản vẽ cũ không còn đúng, hãy đổi nhóm mã') : canEdit ? 'Bấm đúp để gộp nhanh vật liệu này vào vật liệu khác' : undefined}>{symbolOf(e, lang, legacy, symMap)}</b>}{canEdit && 'sym_manual' in e && (codeEdit?.id === e.id
                      ? <input autoFocus className="sym-in" value={codeEdit.v} placeholder="vd EWD-07" title="Gõ ký hiệu bản vẽ cho riêng mã này rồi Enter; để trống = phần mềm tự đánh số" onClick={x => x.stopPropagation()} onChange={x => setCodeEdit({ id: e.id, v: x.target.value })} onBlur={() => setCodeEdit(null)} onKeyDown={x => { if (x.key === 'Enter') { x.preventDefault(); saveSym(e, codeEdit.v) } if (x.key === 'Escape') setCodeEdit(null) }} onPaste={x => x.stopPropagation()} />
                      : <a className="sym-ed" title="Sửa ký hiệu bản vẽ bằng tay – các mã trước và sau giữ nguyên số" onClick={x => { x.stopPropagation(); setCodeEdit({ id: e.id, v: symbolOf(e, lang, legacy, symMap) }) }}>✎</a>)}{(e.sym_manual ?? '').trim() && <div><span className={'man-badge' + (e.status === 'approved' ? ' lock' : '')} title={e.status === 'approved' ? 'Mã đã duyệt: ký hiệu được khoá, thêm vật liệu mới cũng không làm nhảy số' : 'Ký hiệu này do bạn tự đặt nên phần mềm không tự đánh số lại'}>{e.status === 'approved' ? '🔒 khoá (đã duyệt)' : '✎ sửa tay'}{canEdit && <a onClick={x => { x.stopPropagation(); if (e.status !== 'approved' || confirm('Bỏ khoá ký hiệu của mã đã duyệt? Ký hiệu sẽ tự đánh số lại và có thể khác với hồ sơ đã gửi.')) saveSym(e, null) }} title="Trả về đánh số tự động">↺</a>}</span></div>}{dupSym.has(symbolOf(e, lang, legacy, symMap)) && <div><span className="miss-badge" title="Có mã khác đang dùng đúng ký hiệu này – sửa lại một trong hai">⚠ trùng ký hiệu</span></div>}{e.spec_stale && <div><span className="miss-badge" title="Vật liệu đã đổi loại: ký hiệu bản vẽ + thông số kỹ thuật cũ có thể sai. Sửa xong bấm để tắt cảnh báo.">{e.spec_stale === 'incomplete' ? '⚠ chưa đủ cấu tạo' : '⚠ đổi sang ' + (KIND_VN[e.spec_stale] ?? e.spec_stale)}{canEdit && <a style={{ marginLeft: 6, cursor: 'pointer', textDecoration: 'underline' }} onClick={async () => { await saveEntry(e, { spec_stale: null }); d.reload() }}>đã xem lại</a>}</span></div>}{canEdit && <div><GroupPicker compact value={e.group_code} onPick={async g => { const err = await changeGroup(e, g, d.entries); if (err) alert(err.message); else d.reload() }} /></div>}{ms.length > 0 && <div><span className="miss-badge" title={'Còn thiếu: ' + missText(ms) + (ms.every(m => String(m.key).endsWith('_en')) ? ' — tiếng Việt đã đủ, chỉ chưa có bản tiếng Anh (chuyển sang “Tiếng Việt” để ẩn cảnh báo này)' : '')}>{ms.every(m => String(m.key).endsWith('_en')) ? '⚠ chưa có tiếng Anh' : `⚠ thiếu ${new Set(ms.map(m => m.label)).size}`}</span></div>}{e.link_id && <div><span className="link-badge" title={'Liên kết đồng bộ với: ' + (linkedWith(e, d.entries).map(x => x.code).join(', ') || '—')}>🔗 {linkedWith(e, d.entries).map(x => x.code).join(', ')}</span></div>}<div><span className={'src src-' + e.source}>{e.source === 'image' ? 'Ảnh' : e.source === 'inferred' ? 'Suy luận' : 'Tay'}</span></div></td>
                    <td className="c-vl"><CodeList e={e} miss={M('product_code')} sym={symbolOf(e, lang, legacy, symMap)} />{cbar(e, 'vl')}</td>
                    <td><select value={sectionOf(e).key} disabled={!canEdit} onClick={x => x.stopPropagation()} onChange={x => setSection(e, os, x.target.value)}>{bandKeys().map(b => <optgroup key={b} label={bandTitle(b, lang)}>{allSections().filter(x => x.band === b).map(x => <option key={x.key} value={x.key}>{sectionTitle(x, lang)}</option>)}</optgroup>)}</select>
                      {shortBi(e, 'part', 24, lang) ? <div className="ed-line bi"><Ed e={e} k="part_vn" ph="Bộ phận áp dụng" /><span className="bi-sl">/</span><Ed e={e} k="part_en" ph="Part (EN)" /></div> : pair('part', lang).map(k => <div key={String(k)} className={'ed-line' + (String(k).endsWith('_en') ? ' en' : '')}>{lang === 'both' && <i>{flag(k)}</i>}<Ed e={e} k={k} ph="Bộ phận áp dụng" /></div>)}</td>
                    <td className={'c-loc' + (locs.length > 10 ? ' many' : '')}><div className="loc-flow">{(() => { const real = realRooms(); const all = real.length > 1 && real.every(r => locs.some(l => l.room.id === r.id)); return all ? <span className="loc-tag all" title={`Áp dụng cho ${real.length} phòng`}>★ Tất cả các phòng{canEdit && <a className="loc-x" title="Bỏ khỏi tất cả các phòng" onClick={ev => { ev.stopPropagation(); delAllLoc(e) }}>✕</a>}</span> : null })()}{locs.filter(() => { const real = realRooms(); return !(real.length > 1 && real.every(r => locs.some(l => l.room.id === r.id))) }).map(l => <span key={l.room.id} className={'loc-tag' + (l.room.id === room?.id ? ' here' : '') + (canEdit ? ' drag' : '')} draggable={canEdit} title={canEdit ? 'Kéo thả sang vật liệu khác để chuyển CẢ phòng này (vị trí + hình phối cảnh). Giữ Ctrl để sao chép.' : undefined} onDragStart={ev => { ev.dataTransfer.setData('text/dmvl-room', e.id + '|' + l.room.id); ev.dataTransfer.effectAllowed = 'copyMove' }} onDragEnd={() => setDropId(null)}>{roomName(l.room, lang)}{canEdit && <a className="loc-x" title="Bỏ vị trí này" onClick={ev => { ev.stopPropagation(); delLoc(e, l.room) }}>✕</a>}</span>)}
                      </div>{canEdit && locs.length > 0 && <select className="loc-add" value="" onClick={x => x.stopPropagation()} onChange={x => { const r = d.rooms.find(z => z.id === x.target.value); if (!r) return; const add = (cur: string | null | undefined, t: string, w: string) => (cur?.trim() ? cur.trim().replace(/\.$/, '') + '; ' : w + ' ') + t; saveEntry(e, { loc_note_vn: add(e.loc_note_vn, r.name_vn, 'Trừ:'), loc_note_en: add(e.loc_note_en, r.name_en || r.name_vn, 'Except:') }).then(er => er && alert(er.message)) }}><option value="">⊘ ghi chú: trừ phòng…</option>{d.rooms.map(r => <option key={r.id} value={r.id}>{r.code} {r.name_vn}</option>)}</select>}{canEdit && <select className="loc-add" value="" onClick={x => x.stopPropagation()} onChange={x => x.target.value === '__all' ? addAllLoc(e) : addLoc(e, x.target.value)}><option value="">＋ thêm phòng…</option>{realRooms().some(r => !locs.some(l => l.room.id === r.id)) && <option value="__all">★ Tất cả các phòng ({realRooms().length})</option>}{d.rooms.filter(r => !locs.some(l => l.room.id === r.id)).map(r => <option key={r.id} value={r.id}>{r.code} {r.name_vn}</option>)}</select>}{(canEdit || e.loc_note_vn || e.loc_note_en) && <div className="loc-note">{lang !== 'en' && <div className="ed-line"><Ed e={e} k="loc_note_vn" ph="Ghi chú vị trí (vd. trừ WC, chỉ khu lưu trú…)" /></div>}{lang !== 'vn' && <div className="ed-line en"><Ed e={e} k="loc_note_en" ph="Location note (EN)" /></div>}</div>}{cbar(e, 'loc')}</td>
                    <td className="c-img">{shown.length ? shown.map(o => <span key={o.id} className="shot-wrap" draggable={canEdit} title={canEdit ? 'Kéo thả sang vật liệu khác để chuyển ảnh của phòng này (cả vị trí phòng). Giữ Ctrl = sao chép; giữ Shift = chỉ riêng hình này' : undefined} onDragStart={ev => { ev.dataTransfer.setData('text/dmvl-occ', o.id); ev.dataTransfer.effectAllowed = 'copyMove' }} onDragEnd={() => setDropId(null)}><OccCrop d={d} o={o} height={64} maxWidth={90} /><div className="shot-cap" title={o.note ?? ''} onClick={ev => { ev.stopPropagation(); if (canEdit) { setNoteTxt(o.note ?? ''); setShotNote(o) } }}>{o.room_id ? d.rooms.find(r => r.id === o.room_id)?.code : ''}{o.note ? ' · ' + o.note : canEdit ? ' ✎' : ''}</div>{canEdit && <a className="shot-x" title="Xoá hình này" onClick={ev => { ev.stopPropagation(); delShot(o) }}>✕</a>}</span>)
                      : null}
                    {(shots.length > shown.length || missRooms.length > 0) && <div className="small muted" style={{ cursor: 'pointer' }} title="Bấm vào dòng để xem đủ ảnh các phòng">＋ {shots.length > shown.length ? `${shots.length - shown.length} ảnh khác` : ''}{shots.length > shown.length && missRooms.length ? ' · ' : ''}{missRooms.length ? `${missRooms.length} phòng chưa khoanh` : ''} – bấm để xem đủ</div>}
                    {!shots.length && <div className="ic-none tiny" style={canEdit ? { cursor: 'pointer' } : undefined} title={canEdit ? 'Bấm để chọn ảnh phòng (theo tầng) và khoanh vật liệu' : undefined} onClick={canEdit ? ev => { ev.stopPropagation(); setShotRoom(null); setShotFor(e) } : undefined}><span>{e.source === 'inferred' ? 'Suy luận' : 'Chưa có ảnh'}{canEdit ? ' – bấm để chọn' : ''}</span></div>}
                    {isAdmin && locs.some(l => !shots.some(o => o.room_id === l.room.id) && d.pages.some(p => p.room_id === l.room.id && p.kind === 'render')) && <div><button className="btn ghost sm" title="AI chỉ bổ sung ảnh khoanh còn thiếu (an toàn: không tạo mới, không đổi dữ liệu)" onClick={ev => { ev.stopPropagation(); scanMissing(e, locs.filter(l => !shots.some(o => o.room_id === l.room.id)).map(l => l.room.id)) }}>🔍 AI khoanh {locs.filter(l => !shots.some(o => o.room_id === l.room.id)).length} phòng còn thiếu</button></div>}
                      {canEdit && <button className="btn ghost sm" title="Thêm hình phối cảnh" onClick={ev => { ev.stopPropagation(); setShotRoom(null); setShotFor(e) }}>＋ ảnh</button>}{cbar(e, 'loc')}</td>
                    <td>{shortBi(e, 'name', 30, lang) && <div className="ed-line bi"><Ed e={e} k="name_vn" miss={M('name_vn' as any)} ph="Tên hạng mục" /><span className="bi-sl">/</span><Ed e={e} k="name_en" miss={M('name_en' as any)} ph="Item name (English)" /></div>}{[...(shortBi(e, 'name', 30, lang) ? [] : pair('name', lang)), ...pair('material', lang), ...pair('desc', lang)].map(k => <div key={String(k)} className="ed-line">{lang === 'both' && <i>{flag(k)}</i>}<Ed e={e} k={k} miss={M(k) || (!!e.spec_stale && String(k).startsWith('desc'))} area={!String(k).startsWith('name')} ph={String(k).endsWith('_en') ? (String(k).startsWith('name') ? 'Item name (English – not translated yet)' : String(k).startsWith('material') ? 'Material / colour / finish' : 'Specification') : String(k).startsWith('name') ? 'Tên hạng mục' : String(k).startsWith('material') ? 'Vật liệu / màu / bề mặt' : 'Thông số kỹ thuật'} /></div>)}
                      {lang !== 'en' && <div className="ed-line lab"><i>Cấu tạo</i><Ed e={e} k="composition" miss={!!e.spec_stale} area ph="Cấu tạo (vật liệu thành phần)" /></div>}
                      {lang !== 'vn' && 'composition_en' in e && (!!(e.composition ?? '').trim() || !!(e.composition_en ?? '').trim()) && <div className="ed-line lab en"><i>Composition</i><Ed e={e} k="composition_en" area ph="Composition (English – not translated yet)" /></div>}
                      {cbar(e, 'spec')}
                      {!isFinish(e) && (() => {
                        const fr = refsOf(e, fctx), fi = finishIssues(e, fctx), fl = finishLines(e, d.entries, x => symMap.get(x.id) ?? x.code)
                        if (!fr.length && !fi.length && !(canEdit && ['ceiling', 'wall', 'feature_wall', 'base', 'joinery', 'artwork'].includes(e.category ?? ''))) return null
                        return <div className="ed-line lab fin-box no-export" onClick={ev => ev.stopPropagation()}><i>🎨 {lang === 'en' ? 'Finish' : 'Lớp hoàn thiện'}</i>
                          <div>{fr.map(x => <span key={x.id} className="loc-tag">{symMap.get(x.id) ?? x.code}{canEdit && <a className="loc-x" title="Bỏ gắn" onClick={async () => { await saveEntry(e, { finish_refs: fr.filter(y => y.id !== x.id).map(y => y.id) }); d.reload() }}>✕</a>}</span>)}
                            {canEdit && <select className="loc-add" value="" onChange={async x => { if (!x.target.value) return; await saveEntry(e, { finish_refs: [...fr.map(y => y.id), x.target.value] }); d.reload() }}><option value="">＋ gắn mã sơn…</option>{fctx.paint.filter(y => !fr.some(z => z.id === y.id)).map(y => <option key={y.id} value={y.id}>{symMap.get(y.id) ?? y.code} – {String(y.desc_vn ?? y.name_vn).replace(/^[-\s]+/, '').slice(0, 60)}</option>)}</select>}</div>
                          {fl.map((l, k) => <div key={k} className="small muted">→ {lang === 'en' ? l.en : l.vn}</div>)}
                          {fi.map((i, k) => <div key={k} className="small"><span className={'chk-tag chk-' + i.kind}>{i.kind === 'err' ? 'Lỗi' : 'Nên sửa'}</span> {i.text}{canEdit && i.fix && <button className="btn sm primary" style={{ marginLeft: 6 }} onClick={async () => { try { await applyFinishFix(e, i.fix!); d.reload() } catch (err) { toast(String((err as Error).message ?? err)) } }}>{i.fix.label}</button>}{canEdit && <button className="btn ghost sm" style={{ marginLeft: 6 }} title="Cảnh báo này không đúng – bỏ và không báo lại" onClick={async () => { try { await dismissFinish(e, i.key); d.reload() } catch (err) { toast(String((err as Error).message ?? err)) } }}>✕ Không đúng</button>}</div>)}
                        </div>
                      })()}
                      </td>
                    <td className="c-brand"><div className="ed-pre"><b>{lang === 'en' ? 'Origin' : 'Xuất xứ'}:</b><Ed e={e} k="origin" ph="Xuất xứ" /></div><div className="ed-pre"><b>{lang === 'en' ? 'Brand' : 'Thương hiệu'}:</b><Ed e={e} k="brand" ph="Hãng / thương hiệu" /></div>{cbar(e, 'brand')}</td>
                    <td className="c-mat"><MatImage d={d} e={e} />
                      <LinkCell d={d} e={e} />{cbar(e, 'mat')}</td>
                    <td>{pair('note', lang).map(k => <div key={String(k)} className="ed-line">{lang === 'both' && <i>{flag(k)}</i>}<Ed e={e} k={k} area ph="Ghi chú" /></div>)}<OpFlagBadge d={d} entryId={e.id} /><OpRuleBadge d={d} entryId={e.id} />{cbar(e, 'note')}</td>
                    <td className="c-act"><div className="act-col"><StatusDot s={e.status} />
                      {canEdit && <label className={'chg-tick' + (e.changed_at ? ' on' : '')} title="Đánh dấu vật liệu đã chỉnh sửa: tô vàng cả hàng trong phần mềm và trong file xuất" onClick={ev => ev.stopPropagation()}><input type="checkbox" checked={!!e.changed_at} onChange={async ev => { const err = await saveEntry(e, { changed_at: ev.target.checked ? new Date().toISOString() : null }); if (err) alert(err.message); else d.reload() }} /> Đã chỉnh sửa</label>}
                      {!canEdit && e.changed_at && <span className="chg-tick on">Đã chỉnh sửa</span>}
                      {canEdit && <button className={'btn sm' + (e.status === 'approved' ? ' ok-on' : '')} onClick={ev => quick(e, 'approved', ev)}><b>✓</b> Duyệt</button>}
                      {canEdit && can('suggest') && <button className="btn sm no-export" title="Vật Liệu Đề Xuất – tìm mẫu thư viện khớp với phối cảnh (chỉ hiện trong phần mềm, không xuất file)" onClick={ev => { ev.stopPropagation(); setSugE(e) }}><b>✨</b> Đề xuất</button>}
                      <button className="btn ghost sm" title="Chi tiết / chọn mã hãng từ thư viện" onClick={ev => { ev.stopPropagation(); onDetail(e.id) }}><b>⋯</b> Chi tiết</button>
                      {canEdit && locs.length >= 1 && os.length >= 2 && <button className="btn ghost sm" title="Tách vật liệu: chọn các ảnh phối cảnh / phòng thuộc vật liệu mới (vd 2 ghế ở 2 phòng khác nhau)" onClick={ev => { ev.stopPropagation(); setSplitSrc(e) }}><b>⑂</b> Tách…</button>}
                      {canEdit && <button className="btn ghost sm" title="Chép thông số (tên, vật liệu, mô tả, hãng, xuất xứ) của mã này" onClick={ev => { ev.stopPropagation(); copySpec(e) }}><b>⧉</b> Chép</button>}
                      {canEdit && clip && clip.id !== e.id && <button className="btn ghost sm" title={`Dán thông số đã chép từ ${clip.sym} vào mã này`} onClick={ev => { ev.stopPropagation(); void pasteSpec(e) }}><b>⎘</b> Dán từ {clip.sym}</button>}
                      {canEdit && <button className="btn ghost sm" title="Gộp nhanh: chuyển toàn bộ phòng + ảnh phối cảnh của mã này sang mã khác, thông số lấy theo mã đích" onClick={ev => { ev.stopPropagation(); setPickSrc(e) }}><b>⇢</b> Gộp vào…</button>}
                      {canEdit && <button className="btn ghost sm" title="Nhân đôi vật liệu này (vd màu thứ 2) – chép nội dung, chỉ sửa vài chỗ" onClick={ev => { ev.stopPropagation(); onAdd({ copy: e.id, section_key: e.section_key, group: e.group_code, category: cat, name: e.name_vn, part_vn: e.part_vn, parent_id: e.parent_id, hint: `Thêm vật liệu cùng loại với ${e.code} – ${e.name_vn}. Sửa tên/màu cho khác đi.` }) }}><b>＋</b> Nhân đôi</button>}
                      {canEdit && <button className="btn ghost sm" title="Xoá hạng mục này" onClick={ev => { ev.stopPropagation(); del(e) }}><b>🗑</b> Xoá</button>}</div></td>
                  </tr>)
              })}</tbody>
            </table>
          </div>)
      })}
    {shotFor && <AddShot d={d} entry={shotFor} roomId={shotRoom ?? room?.id} onClose={() => { setShotFor(null); setShotRoom(null) }} />}
    {scanning && <div className="modal-bg center"><div className="modal"><span className="spinner" /> AI đang tìm ảnh khoanh cho {scanning}…</div></div>}
    {shotNote && <div className="modal-bg center" onMouseDown={() => setShotNote(null)}><div className="modal" style={{ maxWidth: 520 }} onMouseDown={ev => ev.stopPropagation()}>
      <h3 style={{ margin: 0 }}>Ghi chú cho hình phối cảnh</h3>
      <p className="small muted">Dùng khi hình gốc đang khoanh vật liệu khác (vd thảm) nhưng danh mục đã đổi sang vật liệu mới (vd sàn vinyl): hình vẫn giữ để người xem biết vị trí, chú thích sẽ hiện dưới hình và trong file xuất.</p>
      <div className="row gap" style={{ flexWrap: 'wrap' }}>
        <button className="btn sm" onClick={() => setNoteTxt('Vị trí vật liệu cũ trên phối cảnh – đã đổi sang vật liệu này')}>Vật liệu cũ, đã đổi sang vật liệu này</button>
        <button className="btn sm" onClick={() => setNoteTxt('Hình minh hoạ vị trí – vật liệu thực tế theo thông số bên cạnh')}>Hình minh hoạ vị trí</button>
      </div>
      <input style={{ width: '100%' }} autoFocus value={noteTxt} placeholder="vd: Phối cảnh gốc dùng thảm – đã đổi sang sàn vinyl" onChange={ev => setNoteTxt(ev.target.value)} />
      <div className="row gap" style={{ justifyContent: 'flex-end' }}><button className="btn" onClick={() => setNote(shotNote, null).then(() => setShotNote(null))}>Xoá ghi chú</button><button className="btn primary" onClick={() => setNote(shotNote, noteTxt.trim()).then(() => setShotNote(null))}>Lưu</button></div>
    </div></div>}
    </div>
  )
}
export { BANDS }
