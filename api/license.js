// GK Agentverse — API license/tracking (thay thế GoogleAppsScript_Code.js + Google Sheets).
// Giữ NGUYÊN tên action + field + thông điệp lỗi như bản Apps Script cũ để license.js/manage.js
// phía extension chỉ cần đổi URL gốc, không phải viết lại logic gọi API.

const { createClient } = require('@supabase/supabase-js');

const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD;

function pad(n) { return String(n).padStart(2, '0'); }

function formatExpiryVN(d) {
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
}

// Chấp nhận YYYY-MM-DD, DD/MM/YYYY hoặc bất kỳ chuỗi Date() parse được — giống hệt
// parseExpiryDate() trong GoogleAppsScript_Code.js để tương thích dữ liệu/thói quen nhập cũ.
function parseExpiryDate(val) {
  if (!val) return null;
  const str = String(val).trim();
  const m1 = str.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
  if (m1) return new Date(Date.UTC(+m1[1], +m1[2] - 1, +m1[3], 23, 59, 59));
  const m2 = str.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
  if (m2) return new Date(Date.UTC(+m2[3], +m2[2] - 1, +m2[1], 23, 59, 59));
  const d = new Date(str);
  if (!isNaN(d.getTime())) return d;
  return null;
}

function randomToken() {
  return (
    Date.now().toString(36) +
    Math.random().toString(36).slice(2) +
    Math.random().toString(36).slice(2)
  );
}

function isLockedStatus(status) {
  const s = String(status || 'active').trim().toLowerCase();
  return s === 'locked' || s === 'khoa' || s === 'tạm khóa' || s === 'block';
}

async function handleLogin(q, res) {
  const username = String(q.username || '').trim();
  const password = String(q.password || '').trim();
  const machineId = String(q.machineId || '').trim();

  if (!username) return res.json({ ok: false, error: 'Vui lòng cung cấp Tên tài khoản.' });
  if (!password) return res.json({ ok: false, error: 'Vui lòng cung cấp Mật khẩu.' });
  if (!machineId) return res.json({ ok: false, error: 'Thiếu thông tin Mã máy (Machine ID).' });

  const { data: row, error } = await supabase
    .from('licenses')
    .select('*')
    .ilike('username', username)
    .maybeSingle();

  if (error) return res.json({ ok: false, error: 'Lỗi truy vấn database: ' + error.message });
  if (!row) {
    return res.json({
      ok: false,
      error: `Tài khoản "${username}" không tồn tại trên hệ thống. Vui lòng liên hệ Quản trị viên để được cấp tài khoản.`
    });
  }

  if (String(row.password) !== password) {
    return res.json({ ok: false, error: 'Mật khẩu không chính xác. Vui lòng kiểm tra lại mật khẩu được cấp.' });
  }

  if (isLockedStatus(row.status)) {
    return res.json({ ok: false, error: 'Tài khoản của bạn đã bị tạm khóa. Vui lòng liên hệ Quản trị viên.' });
  }

  const expiryDate = new Date(row.expiry);
  if (isNaN(expiryDate.getTime())) {
    return res.json({ ok: false, error: 'Ngày hết hạn của tài khoản trên hệ thống không hợp lệ. Vui lòng liên hệ Quản trị viên để chỉnh sửa.' });
  }

  const now = new Date();
  const formattedExpiry = formatExpiryVN(expiryDate);

  if (expiryDate.getTime() < now.getTime()) {
    return res.json({
      ok: false,
      expired: true,
      expiryFormatted: formattedExpiry,
      error: `❌ Tài khoản "${username}" đã hết hạn vào ngày ${formattedExpiry}.\n👉 Vui lòng liên hệ Quản trị viên để được gia hạn sử dụng.`
    });
  }

  const sheetMid = String(row.machine_id || '').trim();
  if (!sheetMid) {
    await supabase.from('licenses').update({ machine_id: machineId }).eq('username', row.username);
  } else if (sheetMid.toLowerCase() !== machineId.toLowerCase()) {
    return res.json({
      ok: false,
      lockedToOtherMachine: true,
      sheetMid,
      error: `⚠️ Tài khoản này đã được ghim với máy tính khác!\n• Mã máy đã ghim: ${sheetMid}\n• Mã máy hiện tại: ${machineId}\n\n👉 Nếu đây vẫn là máy của bạn (vừa đổi cấu hình/màn hình hoặc update bản mới), bạn có thể bấm "⚡ Dùng lại Mã máy cũ đã ghim" bên dưới để đăng nhập ngay mà không cần liên hệ Admin!`
    });
  }

  const daysLeft = Math.ceil((expiryDate.getTime() - now.getTime()) / 86400000);
  const token = randomToken();

  await supabase.from('licenses').update({ last_login: now.toISOString() }).eq('username', row.username);
  await supabase.from('usage_events').insert({ username: row.username, event_type: 'login', metadata: { machine_id: machineId } });

  return res.json({
    ok: true,
    username: row.username,
    expiry: expiryDate.toISOString(),
    expiryFormatted: formattedExpiry,
    daysLeft,
    machineId,
    token,
    note: row.note || '',
    message: 'Đăng nhập thành công!'
  });
}

async function handleCheck(q, res) {
  const username = String(q.username || '').trim();
  const machineId = String(q.machineId || '').trim();
  if (!username) return res.json({ ok: false, error: 'Thiếu username' });

  const { data: row, error } = await supabase
    .from('licenses')
    .select('*')
    .ilike('username', username)
    .maybeSingle();

  if (error) return res.json({ ok: false, error: 'Lỗi truy vấn database: ' + error.message });
  if (!row) return res.json({ ok: false, error: 'Tài khoản không tồn tại hoặc đã bị xóa.' });
  if (isLockedStatus(row.status)) return res.json({ ok: false, error: 'Tài khoản đã bị tạm khóa.' });

  const sheetMid = String(row.machine_id || '').trim();
  if (machineId && sheetMid && sheetMid.toLowerCase() !== machineId.toLowerCase()) {
    return res.json({ ok: false, machineMismatch: true, error: 'Tài khoản đã được ghim với máy khác.' });
  }

  const expiryDate = new Date(row.expiry);
  if (isNaN(expiryDate.getTime()) || expiryDate.getTime() < Date.now()) {
    return res.json({ ok: false, error: 'Tài khoản đã hết hạn sử dụng.' });
  }

  const daysLeft = Math.ceil((expiryDate.getTime() - Date.now()) / 86400000);

  // LƯU Ý QUAN TRỌNG: "check" này còn được GỌI TỪ 1 chrome.alarms CHẠY NỀN MỖI 10 PHÚT
  // (worker.js, báo thức 'auto_cookie_sync') — HOÀN TOÀN ĐỘC LẬP với việc nhân sự có thật
  // sự mở/dùng extension hay không, miễn Chrome còn chạy là báo thức vẫn tự gọi. Vì vậy
  // last_check/app_opens KHÔNG được dùng làm tín hiệu "đang hoạt động" trên dashboard —
  // tín hiệu thật nằm ở last_page_view (action=heartbeat), chỉ cập nhật khi 1 trang
  // extension THỰC SỰ được mở (sidebar.js tải trang). last_check/app_opens ở đây chỉ dùng
  // để nội bộ biết license đã đồng bộ lần cuối khi nào.
  const patch = { last_check: new Date().toISOString() };
  if (q.accountsCount !== undefined) patch.accounts_count = Math.max(0, parseInt(q.accountsCount, 10) || 0);
  if (q.fanpagesCount !== undefined) patch.fanpages_count = Math.max(0, parseInt(q.fanpagesCount, 10) || 0);
  if (q.groupCategoriesCount !== undefined) patch.group_categories_count = Math.max(0, parseInt(q.groupCategoriesCount, 10) || 0);
  if (q.groupsTotalCount !== undefined) patch.groups_total_count = Math.max(0, parseInt(q.groupsTotalCount, 10) || 0);
  await supabase.from('licenses').update(patch).eq('username', row.username);
  await supabase.rpc('increment_usage_counter', { p_username: row.username, p_counter: 'app_opens', p_amount: 1 });

  return res.json({
    ok: true,
    active: true,
    expiry: expiryDate.toISOString(),
    expiryFormatted: formatExpiryVN(expiryDate),
    daysLeft,
    note: row.note || ''
  });
}

// ── Action MỚI: tín hiệu "hoạt động thật" — chỉ gọi từ sidebar.js khi 1 trang extension
// THỰC SỰ được mở (không gọi từ báo thức nền), dùng để xác định online/idle/offline trên
// dashboard thay vì last_check (dễ bị báo thức nền 10 phút/lần làm sai lệch — xem handleCheck).
async function handleHeartbeat(q, res) {
  const username = String(q.username || '').trim();
  if (!username) return res.json({ ok: false, error: 'Thiếu username' });

  const { error } = await supabase
    .from('licenses')
    .update({ last_page_view: new Date().toISOString() })
    .ilike('username', username);

  if (error) return res.json({ ok: false, error: 'Lỗi ghi nhận: ' + error.message });
  return res.json({ ok: true });
}

async function handleAddUser(q, res) {
  if (q.admin_pass !== ADMIN_PASSWORD) return res.json({ ok: false, error: 'Sai mật khẩu quản trị Admin.' });

  const username = String(q.username || '').trim();
  const password = String(q.password || '').trim();
  const expiryRaw = String(q.expiry || '').trim();
  const note = String(q.note || '').trim();

  if (!username) return res.json({ ok: false, error: 'Chưa nhập Tên tài khoản.' });
  if (!password) return res.json({ ok: false, error: 'Chưa nhập Mật khẩu.' });
  if (!expiryRaw) return res.json({ ok: false, error: 'Chưa nhập Ngày hết hạn.' });

  const expiryDate = parseExpiryDate(expiryRaw);
  if (!expiryDate) return res.json({ ok: false, error: 'Định dạng ngày hết hạn không hợp lệ (VD: YYYY-MM-DD).' });

  const { data: existing } = await supabase.from('licenses').select('username').ilike('username', username).maybeSingle();
  if (existing) return res.json({ ok: false, error: `Tài khoản "${username}" đã tồn tại trên hệ thống.` });

  const formattedDate = expiryDate.toISOString().slice(0, 10);
  const { error } = await supabase.from('licenses').insert({
    username,
    password,
    expiry: formattedDate,
    machine_id: '',
    status: 'active',
    note
  });
  if (error) return res.json({ ok: false, error: 'Lỗi tạo tài khoản: ' + error.message });

  return res.json({ ok: true, message: `Đã tạo tài khoản "${username}" thành công với hạn dùng đến ${formattedDate}.` });
}

// ── Action MỚI, chỉ dùng 1 lần: di chuyển tài khoản thật từ Google Sheets cũ sang đây,
// giữ nguyên machineId/status/note để khách không phải kích hoạt lại thiết bị. ──
async function handleMigrateUser(q, res) {
  if (q.admin_pass !== ADMIN_PASSWORD) return res.json({ ok: false, error: 'Sai mật khẩu quản trị Admin.' });

  const username = String(q.username || '').trim();
  const password = String(q.password || '').trim();
  const expiryRaw = String(q.expiry || '').trim();
  const machineId = String(q.machineId || '').trim();
  const status = String(q.status || 'active').trim();
  const note = String(q.note || '').trim();

  if (!username) return res.json({ ok: false, error: 'Chưa nhập Tên tài khoản.' });
  if (!password) return res.json({ ok: false, error: 'Chưa nhập Mật khẩu.' });

  const expiryDate = parseExpiryDate(expiryRaw);
  if (!expiryDate) return res.json({ ok: false, error: 'Định dạng ngày hết hạn không hợp lệ.' });

  const { error } = await supabase.from('licenses').upsert({
    username,
    password,
    expiry: expiryDate.toISOString().slice(0, 10),
    machine_id: machineId,
    status,
    note
  }, { onConflict: 'username' });
  if (error) return res.json({ ok: false, error: 'Lỗi di chuyển tài khoản: ' + error.message });

  return res.json({ ok: true, message: `Đã di chuyển tài khoản "${username}".` });
}

async function handleRenew(q, res) {
  if (q.admin_pass !== ADMIN_PASSWORD) return res.json({ ok: false, error: 'Sai mật khẩu quản trị Admin.' });

  const username = String(q.username || '').trim();
  const newExpiryRaw = String(q.expiry || '').trim();
  const addDays = parseInt(q.days || '0', 10) || 0;
  if (!username) return res.json({ ok: false, error: 'Chưa nhập Tên tài khoản cần gia hạn.' });

  const { data: row } = await supabase.from('licenses').select('*').ilike('username', username).maybeSingle();
  if (!row) return res.json({ ok: false, error: `Không tìm thấy tài khoản "${username}".` });

  let finalExpiry = null;
  if (newExpiryRaw) {
    finalExpiry = parseExpiryDate(newExpiryRaw);
  } else if (addDays > 0) {
    const curExpiry = parseExpiryDate(row.expiry) || new Date();
    const base = curExpiry.getTime() > Date.now() ? curExpiry : new Date();
    base.setDate(base.getDate() + addDays);
    finalExpiry = base;
  }
  if (!finalExpiry) return res.json({ ok: false, error: 'Vui lòng cung cấp ngày hết hạn mới hoặc số ngày cần cộng thêm.' });

  const formattedDate = finalExpiry.toISOString().slice(0, 10);
  const patch = { expiry: formattedDate };
  if (String(row.status || '').toLowerCase() === 'locked') patch.status = 'active';

  const { error } = await supabase.from('licenses').update(patch).eq('username', row.username);
  if (error) return res.json({ ok: false, error: 'Lỗi gia hạn: ' + error.message });

  return res.json({ ok: true, message: `Đã gia hạn thành công tài khoản "${username}" đến ngày ${formattedDate}.` });
}

async function handleResetMachine(q, res) {
  if (q.admin_pass !== ADMIN_PASSWORD) return res.json({ ok: false, error: 'Sai mật khẩu quản trị Admin.' });

  const username = String(q.username || '').trim();
  if (!username) return res.json({ ok: false, error: 'Chưa nhập Tên tài khoản.' });

  const { data: row } = await supabase.from('licenses').select('username').ilike('username', username).maybeSingle();
  if (!row) return res.json({ ok: false, error: `Không tìm thấy tài khoản "${username}".` });

  const { error } = await supabase.from('licenses').update({ machine_id: '' }).eq('username', row.username);
  if (error) return res.json({ ok: false, error: 'Lỗi reset mã máy: ' + error.message });

  return res.json({ ok: true, message: `Đã reset Mã máy cho tài khoản "${username}". Khách hàng có thể đăng nhập trên máy tính mới.` });
}

async function handleListUsers(q, res) {
  if (q.admin_pass !== ADMIN_PASSWORD) return res.json({ ok: false, error: 'Sai mật khẩu quản trị Admin.' });

  const { data: rows, error } = await supabase.from('licenses').select('*').order('created_at', { ascending: false });
  if (error) return res.json({ ok: false, error: 'Lỗi tải danh sách: ' + error.message });

  const users = (rows || []).map(row => {
    const expiryDate = row.expiry ? new Date(row.expiry) : null;
    const isExpired = expiryDate ? expiryDate.getTime() < Date.now() : true;
    return {
      username: row.username,
      password: row.password,
      expiry: expiryDate ? formatExpiryVN(expiryDate) : 'Chưa đặt',
      isExpired,
      machineId: row.machine_id || '',
      hasMachine: !!row.machine_id,
      status: row.status || 'active',
      note: row.note || '',
      lastLogin: row.last_login || '',
      lastCheck: row.last_check || '',
      lastPageView: row.last_page_view || '',
      appOpens: row.app_opens || 0,
      totalPosts: row.total_posts || 0,
      totalPostsVia: row.total_posts_via || 0,
      totalPostsFanpage: row.total_posts_fanpage || 0,
      totalGroupsSeeded: row.total_groups_seeded || 0,
      totalScraped: row.total_scraped || 0,
      totalAccountWarmed: row.total_account_warmed || 0,
      accountsCount: row.accounts_count || 0,
      fanpagesCount: row.fanpages_count || 0,
      groupCategoriesCount: row.group_categories_count || 0,
      groupsTotalCount: row.groups_total_count || 0
    };
  });

  return res.json({ ok: true, users });
}

// ── Action MỚI: lịch sử chi tiết từng sự kiện của 1 tài khoản (drill-down trên dashboard) ──
async function handleEvents(q, res) {
  if (q.admin_pass !== ADMIN_PASSWORD) return res.json({ ok: false, error: 'Sai mật khẩu quản trị Admin.' });

  const username = String(q.username || '').trim();
  if (!username) return res.json({ ok: false, error: 'Thiếu username' });

  const limit = Math.min(500, Math.max(1, parseInt(q.limit, 10) || 100));
  const { data: rows, error } = await supabase
    .from('usage_events')
    .select('event_type,event_count,metadata,created_at')
    .ilike('username', username)
    .order('created_at', { ascending: false })
    .limit(limit);

  if (error) return res.json({ ok: false, error: 'Lỗi tải lịch sử: ' + error.message });

  return res.json({
    ok: true,
    events: (rows || []).map(r => ({
      eventType: r.event_type,
      count: r.event_count || 1,
      metadata: r.metadata || null,
      at: r.created_at
    }))
  });
}

// ── Action MỚI: tổng hợp số liệu theo từng tài khoản trong 1 khoảng thời gian (dùng cho
// "hôm nay làm được bao nhiêu" và bảng xếp hạng) — gọi hàm SQL get_usage_summary. ──
async function handlePeriodSummary(q, res) {
  if (q.admin_pass !== ADMIN_PASSWORD) return res.json({ ok: false, error: 'Sai mật khẩu quản trị Admin.' });

  const from = String(q.from || '').trim();
  const to = String(q.to || '').trim();
  if (!from || !to || isNaN(new Date(from).getTime()) || isNaN(new Date(to).getTime())) {
    return res.json({ ok: false, error: 'Thiếu hoặc sai định dạng from/to (ISO datetime).' });
  }

  const { data, error } = await supabase.rpc('get_usage_summary', { p_from: from, p_to: to });
  if (error) return res.json({ ok: false, error: 'Lỗi tổng hợp: ' + error.message });

  // Gộp lại dạng { username: { post_published: n, group_seeded: n, maps_scraped: n, login: n } }
  const byUser = {};
  for (const r of data || []) {
    if (!byUser[r.username]) byUser[r.username] = {};
    byUser[r.username][r.event_type] = Number(r.total) || 0;
  }

  return res.json({ ok: true, from, to, summary: byUser });
}

// ── Action MỚI: ghi nhận 1 sự kiện sử dụng (đăng bài / seeding nhóm / quét Maps...) ──
const TRACK_COUNTER_BY_EVENT = {
  post_published: 'total_posts',
  group_seeded: 'total_groups_seeded',
  maps_scraped: 'total_scraped',
  account_warmed: 'total_account_warmed'
};

async function handleTrack(q, res) {
  const username = String(q.username || '').trim();
  const eventType = String(q.event_type || '').trim();
  const eventCount = Math.max(1, parseInt(q.count || '1', 10) || 1);

  if (!username) return res.json({ ok: false, error: 'Thiếu username' });
  if (!eventType) return res.json({ ok: false, error: 'Thiếu event_type' });

  let metadata = null;
  if (q.metadata) {
    try { metadata = JSON.parse(q.metadata); } catch (_) { metadata = { raw: String(q.metadata) }; }
  }

  const { error } = await supabase.from('usage_events').insert({
    username,
    event_type: eventType,
    event_count: eventCount,
    metadata
  });
  if (error) return res.json({ ok: false, error: 'Lỗi ghi sự kiện: ' + error.message });

  const counterColumn = TRACK_COUNTER_BY_EVENT[eventType];
  if (counterColumn) {
    await supabase.rpc('increment_usage_counter', { p_username: username, p_counter: counterColumn, p_amount: eventCount });
  }

  // Đăng bài: phân loại thêm theo Via cá nhân hay Fanpage để biết nhân sự dùng kênh nào là chính.
  if (eventType === 'post_published' && metadata?.accountType) {
    const sub = metadata.accountType === 'fanpage' ? 'total_posts_fanpage' : 'total_posts_via';
    await supabase.rpc('increment_usage_counter', { p_username: username, p_counter: sub, p_amount: eventCount });
  }

  return res.json({ ok: true });
}

// ── Action MỚI: thống kê sử dụng cho admin (dùng cho dashboard sau này) ──
async function handleStats(q, res) {
  if (q.admin_pass !== ADMIN_PASSWORD) return res.json({ ok: false, error: 'Sai mật khẩu quản trị Admin.' });

  const username = String(q.username || '').trim();
  let query = supabase
    .from('licenses')
    .select('username,last_login,last_check,app_opens,total_posts,total_groups_seeded,total_scraped,accounts_count,fanpages_count,status,expiry');
  if (username) query = query.ilike('username', username);

  const { data, error } = await query.order('last_check', { ascending: false, nullsFirst: false });
  if (error) return res.json({ ok: false, error: 'Lỗi tải thống kê: ' + error.message });

  return res.json({ ok: true, stats: data || [] });
}

module.exports = async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') return res.status(200).end();

  const q = req.query || {};
  const action = String(q.action || 'ping').toLowerCase();

  try {
    if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
      return res.json({ ok: false, error: 'Server chưa cấu hình SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY.' });
    }

    if (action === 'ping') return res.json({ ok: true, message: 'pong' });
    if (action === 'login') return await handleLogin(q, res);
    if (action === 'check') return await handleCheck(q, res);
    if (action === 'heartbeat') return await handleHeartbeat(q, res);
    if (action === 'add_user') return await handleAddUser(q, res);
    if (action === 'migrate_user') return await handleMigrateUser(q, res);
    if (action === 'renew') return await handleRenew(q, res);
    if (action === 'reset_machine') return await handleResetMachine(q, res);
    if (action === 'list_users') return await handleListUsers(q, res);
    if (action === 'events') return await handleEvents(q, res);
    if (action === 'period_summary') return await handlePeriodSummary(q, res);
    if (action === 'track') return await handleTrack(q, res);
    if (action === 'stats') return await handleStats(q, res);

    return res.json({ ok: false, error: `Action không hợp lệ: ${action}` });
  } catch (err) {
    return res.status(500).json({ ok: false, error: String(err && err.message || err) });
  }
};
