import EnFill from '../../components/EnFill'
import { intlPrefix } from '../../lib/sections'
import { syncLibrary } from '../../lib/matLibrary'
import { useMemo, useRef, useState, useEffect } from 'react'
import { useSearchParams } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { CATEGORIES, roomTypeLabel } from '../../lib/codes'
import { allGroups, symbolMap, symbolOf } from '../../lib/sections'
import { clampBox } from '../../lib/crop'
import { approveEntries } from '../../lib/approve'
import type { ProjectData } from '../../lib/useProject'
import type { Entry, Occurrence } from '../../lib/types'
import Crop from '../../components/Crop'
import EntryPanel from '../../components/EntryPanel'
import MaterialPopup from '../../components/MaterialPopup'
import CropActions from '../../components/CropActions'
import { moveCrops, addCrop, undoMove, type MoveRec } from '../../lib/cropMove'
import { toast } from '../../lib/toast'
import { StatusDot } from './MaterialView'
import Bar from '../../components/Bar'
import PlanMap from '../../components/PlanMap'
import RoomSections from '../../components/RoomSections'
import RoomSuggest from '../../components/RoomSuggest'
import AssignBox from '../../components/AssignBox'
import AddMaterial, { type AddPreset } from '../../components/AddMaterial'
import type { Lang } from '../../lib/sections'
import { roomPages } from '../../lib/roomPages'
import { roomStats, heroStyle } from '../../lib/progress'
import { useAuth } from '../../lib/auth'
import RenderViewer from '../../components/RenderViewer'
import { useOnline, colorOf } from '../../lib/presence'
import { roomMissing, missingOf } from '../../lib/missing'

export default function RoomView({ d }: { d: ProjectData }) {
  const [sp, setSp] = useSearchParams()
  const roomId = sp.get('room') ?? d.rooms[0]?.id
  const room = d.rooms.find(r => r.id === roomId)
  const [sel, setSel] = useState<string | null>(null) // entry id
  const [selOcc, setSelOcc] = useState<string | null>(null)
  const [pop, setPop] = useState<string | null>(null) // bảng vật liệu phóng to khi bấm ô khoanh
  const [hidePanel, setHidePanel] = useState(false)
  const [pageIdx, setPageIdx] = useState(0)
  const [draw, setDraw] = useState(false)
  const [drag, setDrag] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(null)
  const [lang, setLang] = useState<Lang>('vn')
  const [flt, setFlt] = useState<'all' | 'pending' | 'inferred' | 'missing'>('all')
  const { canEdit, name, can } = useAuth()
  const [viewId, setViewId] = useState<string | null>(null)
  const online = useOnline()
  const [add, setAdd] = useState({ group: 'DC', name: '', category: 'decor' })
  const [dlg, setDlg] = useState<AddPreset | null>(null)
  const [newMode, setNewMode] = useState(false)   // khoanh vùng mới để gán vật liệu
  const [pendBox, setPendBox] = useState<{ box: number[]; pageId: string } | null>(null)
  const [assignOpen, setAssignOpen] = useState(false)
  const imgRef = useRef<HTMLDivElement>(null)
  const [brushOn, setBrushOn] = useState(false), [brush, setBrush] = useState<string | null>(null), [lastRec, setLastRec] = useState<MoveRec | null>(null), [brushBusy, setBrushBusy] = useState(false)
  useEffect(() => { if (!brushOn) return; const k = (ev: KeyboardEvent) => { if (ev.key === 'Escape') { setBrushOn(false); setDraw(false) } }; window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k) }, [brushOn])

  const pages = roomPages(d.pages, roomId).filter(p => p.kind === 'render' || p.kind === 'plan')
  const page = pages[Math.min(pageIdx, pages.length - 1)]
  const occ = d.occ.filter(o => o.room_id === roomId)
  const entryById = useMemo(() => new Map(d.entries.map(e => [e.id, e])), [d.entries])
  const pageById = useMemo(() => new Map(d.pages.map(p => [p.id, p])), [d.pages])
  const symMap = useMemo(() => symbolMap(d.entries), [d.entries]) // ký hiệu bản vẽ đúng như bảng danh mục (vd PNT-02), không dùng mã nội bộ
  const selEntry = sel ? entryById.get(sel) : undefined

  const stats = useMemo(() => roomStats(d), [d])
  const passes = (e?: Entry) => !!e && (flt === 'all' || (flt === 'pending' ? e.status === 'pending' || e.status === 'review' : e.source === 'inferred'))
  const byCat = CATEGORIES.map(c => ({ c, rows: occ.filter(o => (o.category ?? entryById.get(o.entry_id)?.category) === c.key && passes(entryById.get(o.entry_id))) })).filter(x => x.rows.length)
  const quick = async (e: Entry, status: Entry['status'], ev: React.MouseEvent) => { ev.stopPropagation(); const er = status === 'approved' ? await approveEntries([e.id], d.entries) : (await supabase.from('entries').update({ status }).eq('id', e.id)).error; if (er) alert(er.message); if (status === 'approved') syncLibrary(e.project_id, [{ ...e, status }]); d.reload() }
  const goto = (dir: number) => { const i = d.rooms.findIndex(r => r.id === roomId); const r = d.rooms[i + dir]; if (r) { setSp({ room: r.id }); setPageIdx(0); setSel(null) } }

  const pick = (o: Occurrence) => {
    setSel(o.entry_id); setSelOcc(o.id); setPop(o.entry_id); setHidePanel(true)
    const i = pages.findIndex(p => p.id === o.page_id); if (i >= 0) setPageIdx(i)
  }
  const rel = (ev: React.MouseEvent) => {
    const r = imgRef.current!.getBoundingClientRect()
    return { x: (ev.clientX - r.left) / r.width, y: (ev.clientY - r.top) / r.height }
  }
  const finishDraw = async () => {
    if (!drag || !page || (!selOcc && !newMode && !brushOn)) return
    const x = Math.min(drag.x0, drag.x1), y = Math.min(drag.y0, drag.y1), w = Math.abs(drag.x1 - drag.x0), h = Math.abs(drag.y1 - drag.y0)
    setDrag(null); setDraw(brushOn)
    if (w < 0.01 || h < 0.01) { setNewMode(false); return }
    if (brushOn) {
      if (!brush) { setPendBox({ box: [x, y, w, h], pageId: page.id }); setAssignOpen(true); return }
      const t = d.entries.find(e => e.id === brush); if (!t || !roomId) return
      setBrushBusy(true); try { const r = await addCrop(d.occ, t, roomId, page.id, [x, y, w, h]); setLastRec(r); toast(r.label, 'ok'); await d.reload() } catch (er: any) { alert(er.message) } setBrushBusy(false); return
    }
    if (newMode) { setNewMode(false); setPendBox({ box: [x, y, w, h], pageId: page.id }); setAssignOpen(true); return }
    await supabase.from('occurrences').update({ bbox: [x, y, w, h], page_id: page.id }).eq('id', selOcc)
    d.reload()
  }
  // Gán vật liệu có sẵn cho vùng vừa khoanh: cập nhật dòng "chưa có vị trí" của phòng nếu có, không thì thêm vị trí mới (origin manual – không bị quét lại ghi đè). Bảng theo danh mục tự cập nhật cột Vị trí.
  const assign = async (e: Entry, category: string) => {
    if (!pendBox && brushOn) { setBrush(e.id); setAssignOpen(false); return }
    if (!pendBox || !roomId) return
    const patch = { bbox: pendBox.box, page_id: pendBox.pageId, category }
    const free = d.occ.find(o => o.room_id === roomId && o.entry_id === e.id && !o.bbox)
    const { error } = free ? await supabase.from('occurrences').update(patch).eq('id', free.id) : await supabase.from('occurrences').insert({ entry_id: e.id, room_id: roomId, origin: 'manual', ...patch })
    if (error) return alert(error.message)
    setAssignOpen(false); setPendBox(null); await d.reload(); setSel(e.id); setSelOcc(null); if (brushOn) setBrush(e.id)
  }
  /** Gán nhanh: bấm ô khoanh = thay vật liệu của ô đó bằng vật liệu đang "cầm"; Alt+bấm = lấy mẫu vật liệu của ô đó để cầm */
  const brushClick = async (o: Occurrence, alt: boolean) => {
    if (!brush || alt) { setBrush(o.entry_id); return }
    const t = d.entries.find(e => e.id === brush); if (!t || o.entry_id === brush) return
    setBrushBusy(true); try { const r = await moveCrops(d.occ, [o], t, 'one'); setLastRec(r); toast(r.label, 'ok'); await d.reload() } catch (er: any) { alert(er.message) } setBrushBusy(false)
  }
  const approveAll = async () => {
    const all = [...new Set(occ.map(o => o.entry_id))].filter(id => entryById.get(id)?.status === 'pending' && entryById.get(id)?.source === 'image')
    // chỉ xác nhận dòng đã đủ thông tin; dòng còn đỏ (thiếu mã sản phẩm, cần rà lại…) để người làm xử lý trước
    const ids = all.filter(id => !missingOf(entryById.get(id)!, lang).length), skip = all.length - ids.length
    if (!ids.length) return alert(skip ? `Cả ${skip} hạng mục còn thiếu thông tin – hãy điền/chọn vật liệu cho các dòng đỏ trước khi xác nhận.` : 'Không có hạng mục nào cần xác nhận.')
    if (!confirm(`Xác nhận ${ids.length} hạng mục đủ thông tin?${skip ? ` (${skip} dòng còn thiếu thông tin sẽ KHÔNG được xác nhận)` : ''} Dòng suy luận vẫn để chờ duyệt.`)) return
    const er = await approveEntries(ids, d.entries); if (er) alert(er.message); d.reload()
  }
  const addItem = () => { if (!room) return; setDlg({ group: add.group, category: add.category, name: add.name, hint: 'Hệ thống sẽ kiểm tra xem vật liệu này đã có mã chưa.' }); setAdd({ ...add, name: '' }) }
  const removeOcc = async (o: Occurrence) => { if (confirm('Bỏ hạng mục này khỏi phòng?')) { await supabase.from('occurrences').delete().eq('id', o.id); d.reload() } }

  const setWork = async (st: 'todo' | 'doing' | 'done') => {
    if (!room) return
    if (st === 'done') {
      const m = roomMissing(d, room.id, lang)
      if (m.rows && !confirm(`Phòng này còn ${m.rows} dòng thiếu thông tin (${m.cells} ô đỏ). Vẫn đánh dấu HOÀN THÀNH?`)) return
    }
    const patch = st === 'todo' ? { work_status: st, assigned_to: null, work_by: null, work_at: null } : { work_status: st, assigned_to: name, work_by: name, work_at: new Date().toISOString() }
    const { error } = await supabase.from('rooms').update(patch).eq('id', room.id)
    if (error) return alert(error.message)
    d.reload()
  }
  const WS = { todo: 'Chưa làm', doing: 'Đang làm', done: 'Đã hoàn thành' } as const
  const ws = room?.work_status ?? 'todo'
  const rm = room ? roomMissing(d, room.id, lang) : { rows: 0, cells: 0 }
  const here = (rid: string) => online.filter(o => o.room === rid && o.project === d.project!.id)

  if (!d.rooms.length) return <div className="card muted">Chưa có phòng. Hãy tải concept ở bước 1.</div>

  return (
    <div className={'room-layout' + (selEntry && !hidePanel ? ' with-panel' : '')}>
      <div className="room-list">
        {d.rooms.map(r => {
          const st = stats.get(r.id)!; const hs = heroStyle(d, st.hero, r.id, 16 / 9)
          const rmiss = roomMissing(d, r.id, lang), wk = r.work_status ?? 'todo', hr = here(r.id)
          return (
            <button key={r.id} className={'room-btn' + (r.id === roomId ? ' on' : '')} onClick={() => { setSp({ room: r.id }); setPageIdx(0); setSel(null) }}>
              <div className="rb-img" style={hs}><span className="rc-code">{r.code}</span><span className={'rb-dot ' + st.state} />{wk !== 'todo' && <span className={'ws-tag ' + wk}>{wk === 'done' ? '✓ Xong' : '● Đang làm'}</span>}
                {hr.length > 0 && <span className="rb-here">{hr.slice(0, 3).map(o => <i key={o.id} className="av xs" style={{ background: colorOf(o.id) }} title={o.name + ' đang xem phòng này'}>{o.name.split(/\s+/).slice(-1)[0][0]}</i>)}</span>}</div>
              <div className="rb-name">{r.name_vn}</div>
              <Bar approved={st.approved} pending={st.pending + st.review} total={st.total} height={5} />
              <span className="small muted">{st.approved}/{st.total} mã{st.pending + st.review ? ` · ${st.pending + st.review} chờ` : ''}</span>
              {r.work_by && wk !== 'todo' && <span className="small muted">{r.work_by}</span>}
              {st.total > 0 && <span className={'small ' + (rmiss.rows ? 'bad-text' : 'ok-text')}>{rmiss.rows ? `⚠ ${rmiss.rows} dòng thiếu` : '✓ đủ thông tin'}</span>}
            </button>)
        })}
      </div>

      {viewId && d.pages.find(x => x.id === viewId) && <RenderViewer d={d} pageId={viewId} onClose={() => setViewId(null)} onGo={setViewId} />}
      <div className="room-main">
        {page ? (
          <div className="viewer">
            <div className="row between">
              <div className="page-strip">{pages.map((p, i) => <button key={p.id} className={'ps-tile' + (i === pageIdx ? ' on' : '')} onClick={() => setPageIdx(i)} onDoubleClick={() => can('camplan') && setViewId(p.id)} title={can('camplan') ? 'Kích đúp để phóng to, xem mặt bằng và đặt camera' : undefined}><img loading="lazy" decoding="async" src={d.urls[p.thumb_path ?? p.image_path]} alt="" /><span>Tr.{p.page_no}{p.kind === 'plan' ? ' · MB' : ''}</span></button>)}</div>
              <div className="row gap sm-gap">
                {canEdit && <button className={'btn sm' + (brushOn ? ' primary' : '')} title="Chọn một vật liệu rồi bấm lên ô khoanh sai để thay, hoặc kéo chuột lên vùng còn thiếu để gán thêm" onClick={() => { const on = !brushOn; setBrushOn(on); setDraw(on); setNewMode(false); if (on && !brush && sel) setBrush(sel) }}>{brushOn ? '🖌 Đang gán nhanh (Esc để thoát)' : '🖌 Gán nhanh trên ảnh'}</button>}
                {canEdit && <button className={'btn sm' + (newMode ? ' primary' : '')} title="Khoanh một vùng trên ảnh rồi chọn vật liệu có sẵn trong danh mục để gán – dùng khi phòng bị thiếu vật liệu" onClick={() => { setNewMode(!newMode); setDraw(!newMode) }}>{newMode ? 'Kéo chuột trên ảnh để khoanh vùng…' : '✚ Khoanh & gán vật liệu'}</button>}
                {canEdit && selOcc && !newMode && <button className={'btn sm' + (draw ? ' primary' : '')} onClick={() => setDraw(!draw)}>{draw ? 'Kéo chuột trên ảnh để khoanh…' : '✎ Khoanh lại vùng cho mục đang chọn'}</button>}
              </div>
            </div>
            {(() => {
              const cam = page.camera as any, pp = cam?.plan_page_id ? d.pages.find(x => x.id === cam.plan_page_id) : (page.kind === 'plan' ? page : (room?.plan ? d.pages.find(x => x.id === room.plan.page_id) : undefined))
              if (!pp || (!cam?.plan_page_id && !room?.plan)) return null
              return <details className="card" style={{ margin: '8px 0' }}><summary><b>Vị trí trên mặt bằng</b> – camera, vùng phòng, ghế/bàn đếm được</summary><PlanMap url={d.urls[pp.image_path]} plan={room?.plan} cam={cam} cams={(page.views as any)?.cams} planPage={pp} room={room} /></details>
            })()}
            {brushOn && <div className="brush-bar small">{(() => { const be = brush ? entryById.get(brush) : null; return <>
              <b>🖌 Vật liệu đang cầm:</b> {be ? <b style={{ color: '#b45309' }}>{symbolOf(be, lang, undefined, symMap)} {be.name_vn}</b> : <i>chưa chọn</i>} · <a style={{ cursor: 'pointer' }} onClick={() => { setPendBox(null); setAssignOpen(true) }}>chọn vật liệu khác…</a>{lastRec && <> · <a style={{ cursor: 'pointer' }} onClick={async () => { await undoMove(lastRec); setLastRec(null); toast('Đã hoàn tác', 'ok'); d.reload() }}>↶ hoàn tác</a></>}
              <div className="muted">Bấm ô khoanh = thay bằng vật liệu này · Kéo chuột trên vùng trống = gán thêm vùng còn thiếu · Alt+bấm ô = lấy mẫu vật liệu của ô đó · Esc = thoát{brushBusy ? ' · đang lưu…' : ''}</div></> })()}</div>}
            <div ref={imgRef} className={'img-wrap' + (draw ? ' drawing' : '') + (brushOn ? ' brushing' : '')}
              onMouseDown={e => { if (draw) { const p = rel(e); setDrag({ x0: p.x, y0: p.y, x1: p.x, y1: p.y }) } }}
              onMouseMove={e => { if (draw && drag) { const p = rel(e); setDrag({ ...drag, x1: p.x, y1: p.y }) } }}
              onMouseUp={finishDraw}>
              <img loading="lazy" decoding="async" src={d.urls[page.image_path]} alt="" draggable={false} />
              <svg viewBox="0 0 1 1" preserveAspectRatio="none">
                {occ.filter(o => o.page_id === page.id && o.bbox).map(o => {
                  const [x, y, w, h] = clampBox(o.bbox!)
                  const e = entryById.get(o.entry_id)
                  const on = o.entry_id === (brushOn ? brush : sel)
                  return <g key={o.id} onClick={ev => brushOn ? brushClick(o, ev.altKey) : !draw && pick(o)} className={'bb' + (on ? ' on' : '') + (e && (e.status === 'approved' || e.lib_id) ? ' done' : '') + (e?.source === 'inferred' ? ' inf' : '')}>
                    <rect x={x} y={y} width={w} height={h} vectorEffect="non-scaling-stroke" />
                  </g>
                })}
                {drag && <rect className="drag" x={Math.min(drag.x0, drag.x1)} y={Math.min(drag.y0, drag.y1)} width={Math.abs(drag.x1 - drag.x0)} height={Math.abs(drag.y1 - drag.y0)} vectorEffect="non-scaling-stroke" />}
              </svg>
              {occ.filter(o => o.page_id === page.id && o.bbox).map(o => {
                const [x, y] = clampBox(o.bbox!); const e = entryById.get(o.entry_id)
                return <span key={o.id} className={'bb-label' + (o.entry_id === (brushOn ? brush : sel) ? ' on' : '') + (e && (e.status === 'approved' || e.lib_id) ? ' done' : '')} style={{ left: `${x * 100}%`, top: `${y * 100}%` }} onClick={ev => brushOn ? brushClick(o, ev.altKey) : !draw && pick(o)}>{e ? symbolOf(e, lang, undefined, symMap) : ''}</span>
              })}
            </div>
          </div>
        ) : <div className="card muted">Phòng chưa có trang phối cảnh.</div>}

        <div className="card">
          <div className="row between">
            <div className="row gap sm-gap"><button className="btn ghost sm" onClick={() => goto(-1)}>←</button><h3 style={{ margin: 0 }}>{room?.code} {room?.name_vn} – {new Set(occ.map(o => o.entry_id)).size} hạng mục</h3><button className="btn ghost sm" onClick={() => goto(1)}>→</button></div>
            {canEdit && <button className="btn sm" onClick={approveAll}>✓ Xác nhận tất cả mục nhìn thấy</button>}
          </div>
          <div className={'work-bar ws-' + ws}>
            <span className={'ws-pill ' + ws}>{WS[ws]}</span>
            {room?.work_by && ws !== 'todo' && <span className="small">{ws === 'done' ? 'Hoàn thành bởi' : 'Người làm:'} <b>{room.work_by}</b>{room.work_at ? ` · ${new Date(room.work_at).toLocaleString('vi-VN')}` : ''}</span>}
            {here(room?.id ?? '').filter(o => o.name !== name).length > 0 && <span className="small muted">Đang xem cùng: {here(room!.id).filter(o => o.name !== name).map(o => o.name).join(', ')}</span>}
            <span className={'small ' + (rm.rows ? 'bad-text' : 'ok-text')} style={{ marginLeft: 'auto' }}>{rm.rows ? `⚠ ${rm.rows} dòng còn thiếu thông tin (${rm.cells} ô)` : (stats.get(room?.id ?? '')?.total ? '✓ Đã đủ thông tin các ô bắt buộc' : '')}</span>
            {canEdit && ws === 'todo' && <button className="btn sm" onClick={() => setWork('doing')}>▶ Nhận phòng này</button>}
            {canEdit && ws !== 'done' && <button className="btn primary sm" onClick={() => setWork('done')}>✓ Hoàn thành phòng</button>}
            {canEdit && ws === 'done' && <button className="btn sm" onClick={() => setWork('doing')}>↺ Mở lại để sửa</button>}
          </div>
          {room?.concept_counts?.length ? <p className="small muted">Số liệu concept: {room.concept_counts.map(c => `${c.label}: ${c.qty}`).join(' · ')}</p> : null}
          {d.warnings.filter(w => w.room_id === roomId).map(w => <div key={w.id} className="warnline">⚠ {w.text}</div>)}
          <div className="chips" style={{ margin: '10px 0' }}>
            <span className="small muted">Ngôn ngữ / ký hiệu:</span>
            {([['vn', 'Tiếng Việt'], ['en', 'English'], ['both', 'Song ngữ']] as const).map(([k, l]) => <button key={k} className={'chip' + (lang === k ? ' on' : '')} onClick={() => setLang(k)}>{l}</button>)}
            <span className="small muted" style={{ marginLeft: 12 }}>Lọc:</span>
            {([['all', 'Tất cả'], ['pending', 'Chờ duyệt'], ['inferred', 'Suy luận (không thấy trong ảnh)'], ['missing', `⚠ Thiếu thông tin${rm.rows ? ' (' + rm.rows + ')' : ''}`]] as const).map(([k, l]) => <button key={k} className={'chip' + (flt === k ? ' on' : '')} onClick={() => setFlt(k)}>{l}</button>)}
          </div>
          <EnFill d={d} lang={lang} />
          <RoomSections d={d} room={room!} focusOcc={selOcc ?? undefined} lang={lang} filter={flt} sel={sel} onPick={pick} onDetail={id => { setSel(id); setSelOcc(o => (o && d.occ.find(x => x.id === o)?.entry_id === id ? o : null)); setHidePanel(false) }} onRemove={removeOcc} onAdd={setDlg} />
          {room && <RoomSuggest d={d} room={room} onAdd={setDlg} />}
          {canEdit && <div className="row gap add-row">
            <select value={add.category} onChange={e => setAdd({ ...add, category: e.target.value })}>{CATEGORIES.map(c => <option key={c.key} value={c.key}>{c.vn}</option>)}</select>
            <select value={add.group} onChange={e => setAdd({ ...add, group: e.target.value })}>{allGroups().map(g => <option key={g.code} value={g.code}>{intlPrefix(g.code)} – {g.vn}</option>)}</select>
            <input placeholder="Thêm hạng mục bị thiếu, vd: Ghế băng thay đồ" value={add.name} onChange={e => setAdd({ ...add, name: e.target.value })} onKeyDown={e => e.key === 'Enter' && addItem()} style={{ flex: 1 }} />
            <button className="btn primary sm" onClick={addItem}>+ Thêm</button>
          </div>}
        </div>
      </div>

      {assignOpen && roomId && <AssignBox d={d} roomId={roomId} symLabel={e => symbolOf(e, lang, undefined, symMap)} onPick={assign} onClose={() => { setAssignOpen(false); setPendBox(null) }}
        onNew={g => { setAssignOpen(false); setDlg({ group: g || add.group, category: add.category, name: '', hint: 'Vật liệu mới sẽ được gán luôn vào vùng bạn vừa khoanh.' }) }} />}
      {dlg && room && <AddMaterial d={d} room={room} preset={dlg} onClose={() => { setDlg(null); setPendBox(null) }} onDone={async id => {
        setDlg(null); setSel(id); setSelOcc(null)
        if (pendBox) {   // vật liệu mới tạo từ vùng khoanh: gắn vùng vào vị trí của phòng
          const mine = d.occ.find(o => o.room_id === roomId && o.entry_id === id && !o.bbox)
          const patch = { bbox: pendBox.box, page_id: pendBox.pageId }
          if (mine) await supabase.from('occurrences').update(patch).eq('id', mine.id)
          else { const { data: fresh } = await supabase.from('occurrences').select('id').eq('room_id', roomId!).eq('entry_id', id).is('bbox', null).limit(1); if (fresh?.[0]) await supabase.from('occurrences').update(patch).eq('id', fresh[0].id); else await supabase.from('occurrences').insert({ entry_id: id, room_id: roomId, origin: 'manual', ...patch }) }
          setPendBox(null); d.reload()
        }
      }} />}
      {selEntry && !hidePanel && <EntryPanel d={d} entry={selEntry} focusOcc={selOcc ?? undefined} onClose={() => { setSel(null); setSelOcc(null) }} />}
      {pop && <MaterialPopup d={d} entryId={pop} focusOcc={selOcc ?? undefined} lang={lang} onClose={() => setPop(null)} onDetail={id => { setPop(null); setSel(id); setHidePanel(false) }} actions={canEdit && selOcc && d.occ.some(x => x.id === selOcc) ? <CropActions d={d} occId={selOcc} symLabel={e => symbolOf(e, lang, undefined, symMap)} onChanged={id => { if (id) { setPop(id); setSel(id) } else setPop(null) }} /> : undefined} />}
    </div>
  )
}
