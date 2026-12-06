-- Chạy 1 lần trong Supabase SQL Editor (bảng licenses đã có sẵn dữ liệu, đây là ALTER, không phải tạo mới).
alter table licenses add column if not exists accounts_count integer not null default 0;
alter table licenses add column if not exists fanpages_count integer not null default 0;
