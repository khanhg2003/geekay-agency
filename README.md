# GK Agentverse — Backend (Vercel + Supabase)

Thay thế Google Sheets + Apps Script làm nơi lưu license, đồng thời thêm tracking sử dụng
(tần suất mở app, lần đăng nhập gần nhất, số bài đã đăng, số nhóm đã seeding, số data đã quét).

## Cấu trúc

- `api/license.js` — 1 API endpoint duy nhất (`/api/license`), định tuyến theo `?action=...`,
  giữ nguyên tên action + field như bản Apps Script cũ (`login`, `check`, `add_user`, `renew`,
  `reset_machine`, `list_users`) + 2 action mới (`track`, `stats`).
- `sql/schema.sql` — chạy 1 lần trong Supabase SQL Editor để tạo bảng `licenses` + `usage_events`.

## Setup

1. **Supabase**: SQL Editor → dán nội dung `sql/schema.sql` → Run.
2. **Vercel**: Import repo này thành 1 Project mới → Settings → Environment Variables, thêm:
   - `SUPABASE_URL`
   - `SUPABASE_SERVICE_ROLE_KEY` (secret key, không chia sẻ)
   - `ADMIN_PASSWORD` (mật khẩu quản trị tự đặt, thay cho `ADMIN_PASSWORD` cũ trong Apps Script)
3. Deploy. URL endpoint sẽ là `https://<ten-project>.vercel.app/api/license`.

## Các action

| action | Ai gọi | Mục đích |
|---|---|---|
| `login` | extension (license.js) | Đăng nhập username/password, ghim machineId |
| `check` | extension (license.js, định kỳ) | Kiểm tra còn hạn không; đồng thời cập nhật `last_check` + `app_opens` |
| `add_user` | admin (manage.js) | Tạo tài khoản mới (cần `admin_pass`) |
| `renew` | admin (manage.js) | Gia hạn (cần `admin_pass`) |
| `reset_machine` | admin (manage.js) | Gỡ ghim máy (cần `admin_pass`) |
| `list_users` | admin (manage.js) | Danh sách tài khoản + số liệu sử dụng (cần `admin_pass`) |
| `track` | extension (worker.js/panel.js/groups.js...) | Ghi 1 sự kiện: `event_type=post_published\|group_seeded\|maps_scraped`, `count=<số lượng>` |
| `stats` | admin | Thống kê sử dụng theo từng tài khoản (cần `admin_pass`) |

## Việc còn lại phía extension (chưa làm trong lần này)

- `license.js`: đổi `DEFAULT_SCRIPT_URL` → URL Vercel mới.
- `manage.js`: đổi URL admin tương tự.
- `manifest.json`: thêm domain `https://<ten-project>.vercel.app/*` vào `host_permissions`.
- Chèn lệnh gọi `action=track` vào các điểm: sau khi đăng 1 bài thành công, sau khi seeding
  xong 1 nhóm, sau khi quét xong 1 batch Google Maps.
