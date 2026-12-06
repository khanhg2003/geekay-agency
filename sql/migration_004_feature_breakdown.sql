-- Chạy 1 lần trong Supabase SQL Editor.
alter table licenses add column if not exists group_categories_count integer not null default 0;
alter table licenses add column if not exists groups_total_count integer not null default 0;
alter table licenses add column if not exists total_posts_via integer not null default 0;
alter table licenses add column if not exists total_posts_fanpage integer not null default 0;
alter table licenses add column if not exists total_account_warmed integer not null default 0;

-- Cập nhật lại hàm tăng bộ đếm để biết thêm 2 cột mới (whitelist tên cột, không SQL động tuỳ ý).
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
