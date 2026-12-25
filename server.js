// Máy chủ cho website quán. Không cần cài thư viện, chỉ cần Node.js 18 trở lên.
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto');

const PORT = process.env.PORT || 3000;
const DATA = process.env.DATA_DIR || path.join(__dirname, 'data');
const UP = path.join(DATA, 'uploads');
const PUB = path.join(__dirname, 'public');
fs.mkdirSync(UP, { recursive: true });

const file = n => path.join(DATA, n + '.json');
const read = (n, d) => { try { return JSON.parse(fs.readFileSync(file(n), 'utf8')); } catch (e) { if (e.code === 'ENOENT') return d; throw e; } };
const write = (n, v) => { const t = file(n) + '.tmp'; fs.writeFileSync(t, JSON.stringify(v, null, 1), { mode: 0o600 }); fs.renameSync(t, file(n)); };

if (process.argv.includes('--reset-admin')) { fs.rmSync(file('admin'), { force: true }); console.log('Đã xoá tài khoản quản trị. Chạy lại "node server.js" để tạo mới.'); process.exit(); }
if (!fs.existsSync(file('content'))) write('content', JSON.parse(fs.readFileSync(path.join(__dirname, 'content.mau.json'), 'utf8')));

const setupCode = crypto.randomBytes(4).toString('hex');
const sessions = new Map(), hits = new Map(), DAY = 864e5;

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const str = (v, n) => String(v ?? '').trim().slice(0, n);
const fail = (code, msg) => Object.assign(new Error(msg), { code });
const scrypt = (p, s) => new Promise((ok, no) => crypto.scrypt(p, s, 64, (e, k) => e ? no(e) : ok(k)));
const same = async (p, a) => crypto.timingSafeEqual(await scrypt(p, a.salt), Buffer.from(a.hash, 'hex'));
const savePass = async (user, pass) => { if (!user || String(pass || '').length < 8) throw fail(400, 'Mật khẩu cần từ 8 ký tự.'); const salt = crypto.randomBytes(16).toString('hex'); write('admin', { user, salt, hash: (await scrypt(String(pass), salt)).toString('hex') }); };

// Giới hạn số lần gọi theo địa chỉ IP
const ipOf = req => (process.env.TRUST_PROXY ? String(req.headers['x-forwarded-for'] || '').split(',').pop().trim() : '') || req.socket.remoteAddress;
const limit = (req, name, max, ms) => { const k = name + ipOf(req), now = Date.now(), a = (hits.get(k) || []).filter(t => now - t < ms); if (a.length >= max) throw fail(429, 'Bạn thao tác quá nhiều lần, hãy thử lại sau ít phút.'); a.push(now); hits.set(k, a); };
setInterval(() => { const n = Date.now(); for (const [k, a] of hits) if (n - a[a.length - 1] > 9e5) hits.delete(k); for (const [k, t] of sessions) if (t < n) sessions.delete(k); }, 6e5).unref();

const token = req => (/(?:^|; )sid=([a-f0-9]{64})/.exec(req.headers.cookie || '') || [])[1];
const isIn = req => (sessions.get(token(req)) || 0) > Date.now();
const secure = () => process.env.HTTPS ? '; Secure' : '';
const open = res => { const t = crypto.randomBytes(32).toString('hex'); sessions.set(t, Date.now() + 7 * DAY); res.setHeader('Set-Cookie', `sid=${t}; HttpOnly; SameSite=Lax; Path=/; Max-Age=604800${secure()}`); };

const body = (req, max) => new Promise((ok, no) => { let n = 0; const a = []; req.on('data', c => { n += c.length; if (n > max) { no(fail(413, 'Dữ liệu gửi lên quá lớn.')); req.resume(); a.length = 0; } else a.push(c); }); req.on('end', () => ok(Buffer.concat(a))); req.on('error', no); });
const json = async (req, max = 2e4) => { try { const v = JSON.parse(await body(req, max)); if (v && typeof v === 'object') return v; } catch (e) { if (e.code === 413) throw e; } throw fail(400, 'Dữ liệu không hợp lệ.'); };
const checkContent = c => { if (!c.site || !Array.isArray(c.pages) || !Array.isArray(c.products) || !c.pages.every(p => p && Array.isArray(p.secs))) throw fail(400, 'Nội dung không hợp lệ.'); return c; };

// Tính lại tiền ở máy chủ, không tin số tiền do trình duyệt gửi
function orderText(b) {
  const c = read('content'), p = c.products.find(x => x.id === b.item);
  if (!p) throw fail(400, 'Món này không còn trong menu.');
  const q = Math.min(50, Math.max(1, parseInt(b.qty) || 1)), L = b.size === 'L', n = new Date(Date.now() + 252e5), h = n.getUTCHours();
  const off = c.site.off > 0 && h >= c.site.from && h < c.site.to ? +c.site.off : 0;
  const total = Math.round((+p.p + (L ? 6000 : 0)) * q * (1 - off / 100));
  return `${q} × ${p.n} (${L ? 'L' : 'M'}), ${str(b.way, 30)}, ${total.toLocaleString('vi-VN')}đ`;
}
const imgType = b => b.subarray(0, 8).toString('hex') === '89504e470d0a1a0a' ? 'png' : b.subarray(0, 3).toString('hex') === 'ffd8ff' ? 'jpg' : b.subarray(0, 4).toString() === 'RIFF' && b.subarray(8, 12).toString() === 'WEBP' ? 'webp' : null;

const auth = {
  'GET draft': () => read('draft', read('content')),
  'PUT draft': async req => { write('draft', checkContent(await json(req, 3e6))); return {}; },
  'POST publish': async req => { write('content', checkContent(await json(req, 3e6))); return {}; },
  'GET messages': () => read('messages', []).slice().sort((a, b) => b.at - a.at),
  'PATCH messages': async (req, res, id) => { const b = await json(req), a = read('messages', []), m = a.find(x => x.id === id); if (!m) throw fail(404, 'Không tìm thấy đơn.'); m.done = !!b.done; write('messages', a); return {}; },
  'DELETE messages': (req, res, id) => { write('messages', read('messages', []).filter(x => x.id !== id)); return {}; },
  'POST upload': async req => { const b = await body(req, 8e6), t = imgType(b); if (!t) throw fail(400, 'Chỉ nhận ảnh PNG, JPG hoặc WebP.'); const id = crypto.randomBytes(12).toString('hex') + '.' + t; fs.writeFileSync(path.join(UP, id), b); return { id }; },
  'POST password': async (req, res) => { limit(req, 'login', 10, 9e5); const b = await json(req), a = read('admin'); if (!await same(String(b.old || ''), a)) throw fail(403, 'Mật khẩu hiện tại chưa đúng.'); await savePass(a.user, b.pass); sessions.clear(); open(res); return {}; }
};
const anyone = {
  'GET me': req => ({ setup: !read('admin'), in: isIn(req), user: isIn(req) ? read('admin')?.user : undefined }),
  'POST setup': async (req, res) => { limit(req, 'login', 10, 9e5); const b = await json(req); if (read('admin')) throw fail(403, 'Tài khoản quản trị đã tồn tại.'); if (b.code !== setupCode) throw fail(403, 'Mã cài đặt chưa đúng.'); await savePass(str(b.user, 60), b.pass); open(res); return {}; },
  'POST login': async (req, res) => { limit(req, 'login', 10, 9e5); const b = await json(req), a = read('admin'); if (!a || !await same(String(b.pass || ''), a) || b.user !== a.user) throw fail(403, 'Sai tên đăng nhập hoặc mật khẩu.'); open(res); return {}; },
  'POST logout': (req, res) => { sessions.delete(token(req)); res.setHeader('Set-Cookie', 'sid=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0' + secure()); return {}; },
  'POST messages': async req => { limit(req, 'msg', 8, 6e5); const b = await json(req), order = b.kind === 'Đơn hàng', m = { id: crypto.randomBytes(9).toString('hex'), kind: order ? 'Đơn hàng' : 'Liên hệ', name: str(b.name, 80), phone: str(b.phone, 120), note: str(b.note, 1000), what: order ? orderText(b) : str(b.what, 80), at: Date.now(), done: false }; if (!m.name || !m.phone) throw fail(400, 'Cần có tên và số điện thoại.'); const a = read('messages', []); a.push(m); write('messages', a); return {}; }
};

const html = () => { const c = read('content'), n = esc(c.site.name); return `<!DOCTYPE html>
<html lang="vi"><head><meta charset="utf-8"><title>${n}</title><meta name="description" content="${esc(c.site.tag)}"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Baloo+2:wght@700;800&family=Be+Vietnam+Pro:wght@400;600;700&display=swap"><link rel="stylesheet" href="/style.css"></head><body><div id="app"><h1>${n}</h1></div><script type="application/json" id="data">${JSON.stringify(c).replace(/</g, '\\u003c')}</script><script src="/app.js"></script></body></html>`; };
const MIME = { '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp' };
const send = (res, code, type, b) => { res.writeHead(code, { 'Content-Type': type, 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'SAMEORIGIN' }); res.end(b); };
const sendFile = (res, f) => fs.readFile(f, (e, b) => e ? send(res, 404, 'text/plain; charset=utf-8', 'Không tìm thấy') : send(res, 200, MIME[path.extname(f)], b));

const server = http.createServer(async (req, res) => {
  try {
    const p = new URL(req.url, 'http://x').pathname;
    if (p.startsWith('/api/')) {
      const [, , name, id] = p.split('/'), key = req.method + ' ' + name;
      const o = req.headers.origin;
      if (req.method !== 'GET' && o && new URL(o).host !== req.headers.host) throw fail(403, 'Yêu cầu bị từ chối.');
      let fn = Object.hasOwn(anyone, key) && anyone[key];
      if (!fn && Object.hasOwn(auth, key)) { if (!isIn(req)) throw fail(401, 'Phiên đăng nhập đã hết, hãy đăng nhập lại.'); fn = auth[key]; }
      if (!fn) throw fail(404, 'Không tìm thấy.');
      const out = await fn(req, res, id);
      res.setHeader('Cache-Control', 'no-store');
      return send(res, 200, 'application/json; charset=utf-8', JSON.stringify(out));
    }
    if (p === '/') return send(res, 200, 'text/html; charset=utf-8', html());
    if (p === '/app.js' || p === '/style.css') return sendFile(res, path.join(PUB, p));
    const m = /^\/_blob\/([a-f0-9]{24}\.(?:png|jpg|webp))$/.exec(p);
    if (m) return sendFile(res, path.join(UP, m[1]));
    // tenquan.com/login, /quan-tri, /lien-he… mở đúng trang
    const s = /^\/([a-z0-9-]+)\/?$/.exec(p);
    if (s) { res.writeHead(302, { Location: '/#' + s[1] }); return res.end(); }
    send(res, 404, 'text/plain; charset=utf-8', 'Không tìm thấy');
  } catch (e) {
    const known = Number.isInteger(e.code);
    if (!known) console.error(e);
    if (!res.headersSent) send(res, known ? e.code : 500, 'application/json; charset=utf-8', JSON.stringify({ error: known ? e.message : 'Máy chủ gặp lỗi.' }));
  }
});

(async () => {
  if (!read('admin') && process.env.ADMIN_USER && process.env.ADMIN_PASS) {
    await savePass(str(process.env.ADMIN_USER, 60), process.env.ADMIN_PASS);
    console.log('Đã tạo tài khoản quản trị từ biến môi trường.');
  }
  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Website:  http://localhost:${PORT}\nQuản trị: http://localhost:${PORT}/login`);
    if (!read('admin')) console.log(`\nChưa có tài khoản quản trị. Mã cài đặt: ${setupCode}`);
  });
})().catch(e => { console.error(e); process.exit(1); });
