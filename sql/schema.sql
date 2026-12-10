-- GK Agentverse — Schema thay thế Google Sheets (licenses) + bảng tracking sử dụng mới.
-- Cách chạy: vào Supabase Dashboard → SQL Editor → New query → dán toàn bộ file này → Run.

create table if not exists licenses (
  username text primary key,
  password text not null,
  expiry date not null,
  machine_id text not null default '',
  status text not null default 'active',
  note text not null default '',
  last_login timestamptz,
  last_check timestamptz,
  last_page_view timestamptz,
  total_posts integer not null default 0,
  total_posts_via integer not null default 0,
  total_posts_fanpage integer not null default 0,
  total_groups_seeded integer not null default 0,
  total_scraped integer not null default 0,
  total_account_warmed integer not null default 0,
  app_opens integer not null default 0,
  accounts_count integer not null default 0,
  fanpages_count integer not null default 0,
  group_categories_count integer not null default 0,
  groups_total_count integer not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists usage_events (
  id bigint generated always as identity primary key,
  username text not null references licenses(username) on delete cascade,
  event_type text not null,
  event_count integer not null default 1,
  metadata jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_usage_events_username on usage_events(username);
create index if not exists idx_usage_events_created_at on usage_events(created_at);

-- Khoá chặt: chỉ server (Vercel API dùng service_role key) mới đọc/ghi được 2 bảng này.
-- Không tạo policy nào cho anon/publishable key — extension KHÔNG BAO GIỜ gọi thẳng vào
-- Supabase, chỉ gọi qua API Vercel, nên không cần mở quyền truy cập công khai ở đây.
alter table licenses enable row level security;
alter table usage_events enable row level security;

-- Hàm tăng bộ đếm an toàn (whitelist tên cột cố định, không dùng SQL động tuỳ ý để tránh
-- rủi ro injection) — dùng chung cho mọi loại sự kiện tracking.
create or replace function increment_usage_counter(p_username text, p_counter text, p_amount int)
returns void as $$
begin
  if p_counter = 'total_posts' then
    update licenses set total_posts = total_posts + p_amount where username = p_username;
  elsif p_counter = 'total_posts_via' then
    update licenses set total_posts_via = total_posts_via + p_amount where username = p_username;
  elsif p_counter = 'total_posts_fanpage' then
    update licenses set total_posts_fanpage = total_posts_fanpage + p_amount where username = p_username;
  elsif p_counter = 'total_groups_seeded' then
    update licenses set total_groups_seeded = total_groups_seeded + p_amount where username = p_username;
  elsif p_counter = 'total_scraped' then
    update licenses set total_scraped = total_scraped + p_amount where username = p_username;
  elsif p_counter = 'total_account_warmed' then
    update licenses set total_account_warmed = total_account_warmed + p_amount where username = p_username;
  elsif p_counter = 'app_opens' then
    update licenses set app_opens = app_opens + p_amount where username = p_username;
  end if;
end;
$$ language plpgsql security definer;
