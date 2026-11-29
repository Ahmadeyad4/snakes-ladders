// تسجيل الدخول بـ Google / Facebook (ربط الحساب حتى ما تضيع البيانات عند حذف التطبيق)
// الطريقة: OAuth بالمتصفح الخارجي (Google تمنعه داخل WebView). اللعبة تفتح الرابط، وتسأل السيرفر كل ثانيتين عن النتيجة.
// المتغيرات (Render > Environment):
//   GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET
//   FACEBOOK_APP_ID, FACEBOOK_APP_SECRET   (اختياري: FACEBOOK_API_VERSION مثل v21.0، وبدونه يستعمل الإصدار الافتراضي)
//   PUBLIC_URL (اختياري: رابط السيرفر، مثل https://xxxx.onrender.com، إذا ما انكشف تلقائياً)
const crypto = require('crypto');

const G_ID = process.env.GOOGLE_CLIENT_ID || '';
const G_SECRET = process.env.GOOGLE_CLIENT_SECRET || '';
const F_ID = process.env.FACEBOOK_APP_ID || '';
const F_SECRET = process.env.FACEBOOK_APP_SECRET || '';
const F_VER = (process.env.FACEBOOK_API_VERSION || '').replace(/^\/+|\/+$/g, '');
const PUBLIC_URL = (process.env.PUBLIC_URL || '').replace(/\/+$/, '');

const LABELS = { google: 'Google', facebook: 'Facebook' };
const enabled = { google: !!(G_ID && G_SECRET), facebook: !!(F_ID && F_SECRET) };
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
  if (provider === 'google') {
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

// يُستدعى من صفحة الرد (callback). resolve(entry, sub, name) من server.js: يربط أو يحوّل الحساب ويرجّع النتيجة
async function callback(provider, base, params, resolve) {
  const nonce = String(params.get('state') || '');
  const p = pending.get(nonce);
  if (!p || p.provider !== provider || p.used || Date.now() - p.created > TTL) return { err: 'انتهت صلاحية العملية، ارجع للعبة وجرّب مرة ثانية' };
  if (params.get('error') || !params.get('code')) { pending.delete(nonce); return { err: 'تم الإلغاء' }; }
  p.used = true;
  try {
    const prof = provider === 'google' ? await googleProfile(params.get('code'), base) : await facebookProfile(params.get('code'), base);
    p.result = resolve(p, prof.sub, prof.name);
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

module.exports = { providers, label, baseUrl, begin, callback, claim };
