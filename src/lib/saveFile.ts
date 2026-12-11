// Tải file về máy. Việc xuất file chạy mất vài giây (tải lại dữ liệu, dịch EN, dựng ảnh), xong mới tải,
// nên trình duyệt không còn coi là "người dùng vừa bấm" → xếp vào mục TẢI TỰ ĐỘNG và đòi quyền;
// ai đã lỡ bấm "Chặn" thì file không về máy. Vì vậy luôn giữ lại file vừa tạo để bấm tải thủ công.
export type Saved = { url: string; name: string; at: number }
let last: Saved | null = null
const subs = new Set<(s: Saved) => void>()
export const onSaved = (f: (s: Saved) => void) => { subs.add(f); return () => { subs.delete(f) } }
export const lastSaved = () => last

export function saveBlob(blob: Blob, name: string): Saved {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url; a.download = name; a.rel = 'noopener'
  document.body.appendChild(a)       // Firefox/Safari đòi thẻ nằm trong trang mới bấm được
  a.click(); a.remove()
  const s = { url, name, at: Date.now() }
  if (last && last.url !== url) { const old = last.url; setTimeout(() => URL.revokeObjectURL(old), 60000) }
  last = s
  subs.forEach(f => f(s))
  return s
}
