// تسجيل الدخول بـ Google / Facebook (ربط الحساب حتى ما تضيع البيانات عند حذف التطبيق)
// الطريقة: OAuth بالمتصفح الخارجي (Google تمنعه داخل WebView). اللعبة تفتح الرابط، وتسأل السيرفر كل ثانيتين عن النتيجة.
// المتغيرات (Render > Environment):
//   GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET
//   FACEBOOK_APP_ID, FACEBOOK_APP_SECRET   (اختياري: FACEBOOK_API_VERSION مثل v21.0، وبدونه يستعمل الإصدار الافتراضي)
//   TELEGRAM_BOT_TOKEN, TELEGRAM_BOT_USERNAME   (البوت من @BotFather، واليوزر بدون @. ولازم تسوي /setdomain للبوت بنفس دومين السيرفر)
//   PUBLIC_URL (اختياري: رابط السيرفر، مثل https://xxxx.onrender.com، إذا ما انكشف تلقائياً)
const crypto = require('crypto');

const G_ID = process.env.GOOGLE_CLIENT_ID || '';
const G_SECRET = process.env.GOOGLE_CLIENT_SECRET || '';
const F_ID = process.env.FACEBOOK_APP_ID || '';
const F_SECRET = process.env.FACEBOOK_APP_SECRET || '';
const F_VER = (process.env.FACEBOOK_API_VERSION || '').replace(/^\/+|\/+$/g, '');
const T_TOKEN = process.env.TELEGRAM_BOT_TOKEN || '';
const T_BOT = (process.env.TELEGRAM_BOT_USERNAME || '').replace(/^@/, '');
const PUBLIC_URL = (process.env.PUBLIC_URL || '').replace(/\/+$/, '');

const LABELS = { google: 'Google', facebook: 'Facebook', telegram: 'Telegram' };
const enabled = { google: !!(G_ID && G_SECRET), facebook: !!(F_ID && F_SECRET), telegram: !!(T_TOKEN && T_BOT) };
const TTL = 10 * 60 * 1000;
const MAX_PENDING = 3000;
const pending = new Map(); // nonce -> { provider, token, created, used, result }

const providers = () => Object.keys(enabled).filter(p => enabled[p]);
const label = p => LABELS[p] || p;

function baseUrl(req) {
  if (PUBLIC_URL) return PUBLIC_URL;
  const h = req.headers || {};
  const proto = String(h['x-forwarded-proto'] || 'https').split(',')[0].trim();
  return proto + '://' + h.host;
}
const redirectUri = (base, p) => base + '/auth/' + p + '/callback';

// يبدأ عملية تسجيل جديدة: يرجّع رابط يفتحه اللاعب بالمتصفح
function begin(provider, base, token) {
  if (!enabled[provider]) return { err: 'تسجيل الدخول بـ ' + label(provider) + ' غير مفعّل بالسيرفر' };
  if (!token) return { err: 'ما لقيت حسابك، أعد فتح اللعبة' };
  for (const [n, p] of pending) if (p.token === token) pending.delete(n); // عملية وحدة لكل لاعب
  if (pending.size >= MAX_PENDING) return { err: 'السيرفر مشغول، جرّب بعد دقيقة' };
  const nonce = crypto.randomBytes(24).toString('base64url');
  pending.set(nonce, { provider, token, created: Date.now(), used: false, result: null });
  const ru = encodeURIComponent(redirectUri(base, provider));
  let url;
  if (provider === 'telegram') {
    url = base + '/auth/telegram/start?state=' + nonce;
  } else if (provider === 'google') {
    url = 'https://accounts.google.com/o/oauth2/v2/auth?client_id=' + encodeURIComponent(G_ID) + '&redirect_uri=' + ru +
      '&response_type=code&scope=' + encodeURIComponent('openid profile') + '&prompt=select_account&state=' + nonce;
  } else {
    url = 'https://www.facebook.com/' + (F_VER ? F_VER + '/' : '') + 'dialog/oauth?client_id=' + encodeURIComponent(F_ID) +
      '&redirect_uri=' + ru + '&response_type=code&scope=public_profile&state=' + nonce;
  }
  return { url, nonce };
}

const tmo = () => AbortSignal.timeout(10000);

async function googleProfile(code, base) {
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ code, client_id: G_ID, client_secret: G_SECRET, redirect_uri: redirectUri(base, 'google'), grant_type: 'authorization_code' }),
    signal: tmo(),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.id_token) throw new Error('google token ' + r.status + ' ' + (j.error || ''));
  // الرمز وصل من Google مباشرة عبر اتصال آمن من السيرفر للسيرفر، فيكفي فك الحمولة والتأكد من الجهة المستلمة
  const pl = JSON.parse(Buffer.from(String(j.id_token).split('.')[1], 'base64url').toString('utf8'));
  if (pl.aud !== G_ID || !/^(https:\/\/)?accounts\.google\.com$/.test(pl.iss || '') || !pl.sub) throw new Error('google token invalid');
  return { sub: String(pl.sub), name: String(pl.name || pl.given_name || '') };
}

async function facebookProfile(code, base) {
  const v = F_VER ? F_VER + '/' : '';
  const tq = new URLSearchParams({ client_id: F_ID, client_secret: F_SECRET, redirect_uri: redirectUri(base, 'facebook'), code });
  const r = await fetch('https://graph.facebook.com/' + v + 'oauth/access_token?' + tq, { signal: tmo() });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.access_token) throw new Error('facebook token ' + r.status);
  const r2 = await fetch('https://graph.facebook.com/' + v + 'me?' + new URLSearchParams({ fields: 'id,name', access_token: j.access_token }), { signal: tmo() });
  const p = await r2.json().catch(() => ({}));
  if (!r2.ok || !p.id) throw new Error('facebook profile ' + r2.status);
  return { sub: String(p.id), name: String(p.name || '') };
}

// Telegram Login Widget: التحقق من التوقيع (HMAC-SHA256 بمفتاح = SHA256 لتوكن البوت)
function telegramProfile(params) {
  const hash = String(params.get('hash') || '');
  const fields = [];
  for (const [k, v] of params) if (k !== 'hash' && k !== 'state') fields.push(k + '=' + v);
  fields.sort();
  const secret = crypto.createHash('sha256').update(T_TOKEN).digest();
  const calc = crypto.createHmac('sha256', secret).update(fields.join('\n')).digest('hex');
  const a = Buffer.from(calc, 'utf8'), b = Buffer.from(hash, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) throw new Error('telegram bad hash');
  const age = Date.now() / 1000 - Number(params.get('auth_date') || 0);
  if (!(age >= -60 && age < 3600)) throw new Error('telegram stale auth_date');
  const id = String(params.get('id') || '');
  if (!/^\d{1,20}$/.test(id)) throw new Error('telegram bad id');
  const name = [params.get('first_name'), params.get('last_name')].filter(Boolean).join(' ') || params.get('username') || '';
  // الصورة: نقبل فقط روابط تلغرام الرسمية (ضمن الحقول الموقّعة بالـ hash)
  let photo = String(params.get('photo_url') || '');
  if (!/^https:\/\/(t\.me\/i\/userpic\/|[a-z0-9.-]+\.telegram-cdn\.org\/|cdn[0-9]*\.cdn-telegram\.org\/)[A-Za-z0-9_\-\/.]+$/.test(photo) || photo.length > 300) photo = '';
  return { sub: id, name: String(name), photo };
}

// صفحة تحتوي زر Telegram (تنفتح بالمتصفح الخارجي). ترجع null إذا العملية غير صالحة
function telegramPage(nonce) {
  const p = pending.get(String(nonce || ''));
  if (!enabled.telegram || !p || p.provider !== 'telegram' || p.used || Date.now() - p.created > TTL) return null;
  const st = JSON.stringify(nonce).replace(/</g, '\\u003c');
  return '<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>كعدة بلي</title>' +
    '<style>body{font-family:system-ui,sans-serif;background:#141a3a;color:#fff;display:flex;min-height:100vh;align-items:center;justify-content:center;text-align:center;margin:0;padding:20px}.c{max-width:360px}h2{margin:0 0 10px}p{color:#b8c0f0;line-height:1.7}</style></head><body><div class="c">' +
    '<h2>تسجيل الدخول بـ Telegram</h2><p>اضغط الزر وأكّد من تلغرام، وبعدها ارجع للعبة.</p>' +
    '<script async src="https://telegram.org/js/telegram-widget.js?22" data-telegram-login="' + T_BOT.replace(/[^A-Za-z0-9_]/g, '') + '" data-size="large" data-userpic="false" data-radius="12" data-onauth="onTg(user)"></script>' +
    '<script>var ST=' + st + ';function onTg(u){var q=new URLSearchParams();for(var k in u)q.set(k,u[k]);q.set("state",ST);location.href="/auth/telegram/callback?"+q.toString()}</script>' +
    '</div></body></html>';
}

// يُستدعى من صفحة الرد (callback). resolve(entry, sub, name) من server.js: يربط أو يحوّل الحساب ويرجّع النتيجة
async function callback(provider, base, params, resolve) {
  const nonce = String(params.get('state') || '');
  const p = pending.get(nonce);
  if (!p || p.provider !== provider || p.used || Date.now() - p.created > TTL) return { err: 'انتهت صلاحية العملية، ارجع للعبة وجرّب مرة ثانية' };
  if (provider === 'telegram' ? !params.get('hash') : (params.get('error') || !params.get('code'))) { pending.delete(nonce); return { err: 'تم الإلغاء' }; }
  p.used = true;
  try {
    const prof = provider === 'telegram' ? telegramProfile(params)
      : provider === 'google' ? await googleProfile(params.get('code'), base) : await facebookProfile(params.get('code'), base);
    p.result = resolve(p, prof.sub, prof.name, prof.photo || '');
    return p.result.err ? { err: p.result.err } : { ok: true };
  } catch (e) {
    console.error('auth callback failed:', e.message);
    p.result = { err: 'فشل تسجيل الدخول بـ ' + label(provider) + '، جرّب مرة ثانية' };
    return { err: p.result.err };
  }
}

// اللعبة تسأل: هل انتهى التسجيل؟ (لازم نفس توكن اللاعب اللي بدأها)
function claim(nonce, token) {
  const p = pending.get(nonce);
  if (!p || p.token !== token) return null;
  if (!p.result) return { wait: true };
  pending.delete(nonce);
  return p.result;
}

setInterval(() => {
  const now = Date.now();
  for (const [n, p] of pending) if (now - p.created > TTL + 60000) pending.delete(n);
}, 60000).unref();

module.exports = { providers, label, baseUrl, begin, callback, claim, telegramPage };
