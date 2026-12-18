-- Ký hiệu bản vẽ sửa tay: để trống = phần mềm tự đánh số theo vị trí trong nhóm
alter table public.entries add column if not exists sym_manual text;
