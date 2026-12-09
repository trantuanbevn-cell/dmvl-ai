// Nút "Nhân bản" trên thẻ dự án: tạo dự án mới giống hệt để làm phương án khác, dự án gốc giữ nguyên.
import { useState } from 'react'
import type { Project } from '../lib/types'
import { duplicateProject } from '../lib/duplicateProject'
import { toast } from '../lib/toast'

export default function DuplicateProject({ p, onDone }: { p: Project; onDone: (id: string) => void }) {
  const today = new Date().toLocaleDateString('vi-VN')
  const [open, setOpen] = useState(false)
  const [name, setName] = useState(`${p.name} – phương án ${today}`)
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)
  const run = async () => {
    if (!name.trim()) return
    setBusy(true); setMsg('Đang bắt đầu…')
    try { const id = await duplicateProject(p, name.trim(), setMsg); toast('✔ Đã nhân bản dự án', 'ok'); setOpen(false); onDone(id) }
    catch (e) { setMsg('Chưa nhân bản được: ' + String((e as Error).message ?? e)) }
    setBusy(false)
  }
  return <>
    <button className="btn ghost sm" title="Tạo một dự án mới giống hệt dự án này (dữ liệu, ảnh, mặt bằng) để chỉnh phương án khác – dự án gốc giữ nguyên" onClick={() => setOpen(true)}>⧉ Nhân bản</button>
    {open && <div className="modal-back" style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.35)', display: 'grid', placeItems: 'center', zIndex: 1000 }} onClick={() => !busy && setOpen(false)}>
      <div className="card stack" style={{ width: 'min(520px, 92vw)' }} onClick={e => e.stopPropagation()}>
        <h3 style={{ margin: 0 }}>Nhân bản dự án</h3>
        <div className="small muted">Tạo một dự án <b>mới</b> giống hệt “{p.name}”: phòng, phối cảnh, mặt bằng, toàn bộ mã vật liệu, vùng khoanh, ảnh và file. Bạn chỉnh tiếp trên bản mới; <b>dự án gốc giữ nguyên</b> làm phương án cũ.</div>
        <label className="small">Tên dự án mới<input value={name} onChange={e => setName(e.target.value)} disabled={busy} style={{ width: '100%' }} /></label>
        {msg && <div className="small">{busy && <span className="spinner" />} {msg}</div>}
        <div className="row gap" style={{ justifyContent: 'flex-end' }}>
          <button className="btn ghost" disabled={busy} onClick={() => setOpen(false)}>Huỷ</button>
          <button className="btn primary" disabled={busy || !name.trim()} onClick={run}>{busy ? 'Đang nhân bản…' : '⧉ Nhân bản'}</button>
        </div>
      </div>
    </div>}
  </>
}
