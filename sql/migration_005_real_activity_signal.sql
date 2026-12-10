-- Chạy 1 lần trong Supabase SQL Editor.
-- Tín hiệu "hoạt động thật": chỉ cập nhật khi 1 trang extension THỰC SỰ được mở (sidebar.js
-- tải trang), khác với last_check vốn bị báo thức nền (chrome.alarms, 10 phút/lần) cập nhật
-- ngay cả khi không ai thao tác gì — xem comment trong api/license.js (action=heartbeat).
alter table licenses add column if not exists last_page_view timestamptz;
