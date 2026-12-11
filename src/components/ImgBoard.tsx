import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import type { ProjectData } from '../lib/useProject'
import type { Entry, Occurrence } from '../lib/types'
import { pickShots } from '../lib/pickShots'
import { shotItems, matItems, matLays, layoutBox, fitArea, isManual, BOX_W, BOX_HR, type BoxItem, type Lay, type URect } from '../lib/imgLayout'

// hàng đợi 3 luồng: dựng ảnh khung cho hàng chục dòng cùng lúc không làm đơ trang
let active = 0; const waiting: (() => void)[] = []
async function limited<T>(fn: () => Promise<T>): Promise<T> {
  if (active >= 3) await new Promise<void>(r => waiting.push(r))
  active++
  try { return await fn() } finally { active--; waiting.shift()?.() }
}
const cache = new Map<string, unknown>()
function useBuilt<T>(key: string, ready: boolean, build: () => Promise<T>): T | null {
  const [v, setV] = useState<T | null>((cache.get(key) as T) ?? null)
  useEffect(() => {
    if (!ready) return
    const c = cache.get(key) as T | undefined
    if (c) { setV(c); return }
    let off = false
    limited(build).then(r => { cache.set(key, r); if (!off) setV(r) }).catch(() => { if (!off) setV(null) })
    return () => { off = true }
  }, [key, ready])   // eslint-disable-line react-hooks/exhaustive-deps
  return v
}
// Hai ô ảnh của cùng một dòng (phối cảnh ↔ vật liệu) dùng chung diện tích ảnh để cân nhau
const areas = new Map<string, { s?: number; m?: number }>(), subs = new Set<() => void>()
let ver = 0
function publish(id: string, k: 's' | 'm', v: number | undefined) {
  const cur = areas.get(id) ?? {}
  if (cur[k] === v) return
  areas.set(id, { ...cur, [k]: v }); ver++; subs.forEach(f => f())
}
function useShared(id: string, k: 's' | 'm', own: number | undefined) {
  useEffect(() => { publish(id, k, own); return () => publish(id, k, undefined) }, [id, k, own])
  useSyncExternalStore(cb => { subs.add(cb); return () => { subs.delete(cb) } }, () => ver)
  const other = (areas.get(id) ?? {})[k === 's' ? 'm' : 's']
  return own != null && other != null ? Math.min(own, other) : own
}
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v))

/** Khung ảnh chuẩn – cùng bố cục với file Excel / PDF; kéo để dời, kéo góc dưới-phải để đổi cỡ */
export function ImgBoard({ items, lays, area, canEdit, onSave }: { items: BoxItem[]; lays: (Lay | null | undefined)[]; area?: number; canEdit: boolean; onSave: (l: Lay[] | null) => void }) {
  const ars = items.map(i => i.ar), base = layoutBox(ars, lays, area), manual = isManual(items.length, lays)
  const [drag, setDrag] = useState<URect[] | null>(null)
  const [sel, setSel] = useState<number | null>(null)
  const ref = useRef<HTMLDivElement>(null)
  const rects = drag ?? base
  const begin = (i: number, mode: 'move' | 'size') => (ev: React.PointerEvent) => {
    if (!canEdit) return
    ev.stopPropagation(); ev.preventDefault()
    const W = ref.current!.getBoundingClientRect().width, sx = ev.clientX, sy = ev.clientY, st = base.map(q => ({ ...q }))
    let cur = st, moved = false
    setSel(i)
    const mv = (e2: PointerEvent) => {
      const du = (e2.clientX - sx) / W, dv = (e2.clientY - sy) / W
      if (Math.abs(du) + Math.abs(dv) > 0.004) moved = true
      cur = st.map(q => ({ ...q }))
      const q = cur[i], ar = ars[i]
      if (mode === 'move') { q.x = clamp(st[i].x + du, 0, 1 - q.w); q.y = clamp(st[i].y + dv, 0, BOX_HR - q.h) }
      else { const w = clamp(st[i].w + du, 0.12, Math.max(0.12, Math.min(1 - q.x, (BOX_HR - q.y) * ar))); q.w = w; q.h = w / ar }
      setDrag(cur)
    }
    const up = () => {
      window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up)
      setDrag(null)
      if (moved) onSave(cur.map(q => ({ x: +q.x.toFixed(4), y: +q.y.toFixed(4), w: +q.w.toFixed(4) })))
    }
    window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up)
  }
  return (
    <div className="ibd-wrap" style={{ maxWidth: BOX_W }} onClick={ev => ev.stopPropagation()}>
      <div className="ibd" style={{ aspectRatio: `1 / ${BOX_HR}` }} ref={ref} onPointerDown={() => setSel(null)}>
        {items.map((it, i) => { const q = rects[i]; return q && (
          <div key={i} className={'ibd-it' + (canEdit ? ' ed' : '') + (sel === i ? ' sel' : '')} style={{ left: `${q.x * 100}%`, top: `${q.y / BOX_HR * 100}%`, width: `${q.w * 100}%`, height: `${q.h / BOX_HR * 100}%` }} onPointerDown={begin(i, 'move')}>
            <img src={it.src} draggable={false} alt="" style={{ objectFit: it.raw ? 'contain' : 'fill' }} />
            {canEdit && <span className="ibd-rz" title="Kéo để đổi cỡ ảnh" onPointerDown={begin(i, 'size')} />}
          </div>) })}
      </div>
      {canEdit && items.length > 0 && <div className="ibd-bar">{manual ? <a title="Bỏ chỉnh tay – phần mềm tự xếp theo tỷ lệ ảnh (giống file xuất)" onClick={() => onSave(null)}>↺ Xếp tự động</a> : <span className="muted">Tự xếp · kéo ảnh để chỉnh</span>}</div>}
    </div>
  )
}

/** Cột "Hình ảnh phối cảnh": đúng bộ ≤3 ảnh mà file xuất dùng (ưu tiên ★ đã chọn) */
export function ShotBoard({ d, occ, eid }: { d: ProjectData; occ: Occurrence[]; eid: string }) {
  const { canEdit } = useAuth()
  const picks = pickShots(occ, 3)
  const pageById = new Map(d.pages.map(p => [p.id, p]))
  const ready = picks.every(o => { const p = o.page_id ? pageById.get(o.page_id) : undefined; return (p ? !!d.urls[p.image_path] : true) && (o.view?.img ? !!d.urls[o.view.img] : true) })
  const key = 'S|' + picks.map(o => `${o.id}:${JSON.stringify(o.bbox)}:${JSON.stringify({ ...o.view, lay: null, pick: null })}`).join('|')
  const items = useBuilt(key, ready && picks.length > 0, () => shotItems(occ, pageById, d.urls, 480))
  const lays = (items ?? []).map(i => i.occ.view?.lay)
  const own = items?.length && !isManual(items.length, lays) ? fitArea(items.map(i => i.ar)) : undefined
  const A = useShared(eid, 's', own)
  if (!picks.length) return null
  if (!items) return <div className="small muted">Đang dựng ảnh…</div>
  const save = async (ls: Lay[] | null) => {
    const res = await Promise.all(items.map((it, i) => { const { lay: _l, ...rest } = (it.occ.view ?? {}) as Record<string, unknown>; return supabase.from('occurrences').update({ view: { ...rest, ...(ls ? { lay: ls[i] } : {}) } }).eq('id', it.occ.id) }))
    const er = res.find(r => r.error)?.error; if (er) alert(er.message)
    d.reload()
  }
  return <ImgBoard items={items} lays={lays} area={A} canEdit={canEdit} onSave={save} />
}

/** Cột "Hình ảnh vật liệu": ảnh chính + ≤2 ảnh phụ, cùng khung chuẩn */
export function MatBoard({ d, e }: { d: ProjectData; e: Entry }) {
  const { canEdit } = useAuth()
  const key = 'M|' + JSON.stringify([e.mat_view?.img, e.mat_view?.region, e.mat_extra, e.product_image_url])
  const need = [e.mat_view?.img, ...((e.mat_extra ?? []).map(x => x?.img))].filter(Boolean) as string[]
  const ready = need.every(p => !!d.urls[p]) && !!(need.length || e.product_image_url)
  const items = useBuilt(key, ready, () => matItems(e, d.urls, 420))
  const lays = matLays(e)
  const own = items?.length && !isManual(items.length, lays) ? fitArea(items.map(i => i.ar)) : undefined
  const A = useShared(e.id, 'm', own)
  if (!items?.length) return null
  const save = async (ls: Lay[] | null) => {
    const mv = { img: e.mat_view?.img ?? null, region: e.mat_view?.region ?? null, ...(ls ? { lay: ls } : {}) }
    const { error } = await supabase.from('entries').update({ mat_view: mv }).eq('id', e.id)
    if (error) alert(error.message); else d.reload()
  }
  return <ImgBoard items={items} lays={lays} area={A} canEdit={canEdit} onSave={save} />
}
