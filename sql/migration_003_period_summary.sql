-- Chạy 1 lần trong Supabase SQL Editor.
-- Hàm tổng hợp usage_events theo từng tài khoản + loại sự kiện trong 1 khoảng thời gian
-- (dùng cho "hôm nay làm được bao nhiêu" và bảng xếp hạng).
create or replace function get_usage_summary(p_from timestamptz, p_to timestamptz)
returns table(username text, event_type text, total bigint) as $$
  select username, event_type, sum(event_count)::bigint as total
  from usage_events
  where created_at >= p_from and created_at < p_to
  group by username, event_type;
$$ language sql stable;
