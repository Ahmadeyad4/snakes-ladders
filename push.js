// إشعارات Push للأندرويد عبر Firebase Cloud Messaging (اختيارية)
// تشتغل فقط إذا ضبطت متغير البيئة FCM_SERVICE_ACCOUNT بمحتوى ملف حساب الخدمة (JSON)
// من Firebase Console > Project settings > Service accounts > Generate new private key.
// بدونها ترجع الدوال بصمت، والإشعارات داخل اللعبة والمتصفح تبقى شغالة.
const crypto = require('crypto');
let svc = null;
try {
  if (process.env.FCM_SERVICE_ACCOUNT) {
    svc = JSON.parse(process.env.FCM_SERVICE_ACCOUNT);
    if (!svc.client_email || !svc.private_key || !svc.project_id) svc = null;
  }
} catch (e) { console.error('FCM_SERVICE_ACCOUNT غير صالح:', e.message); svc = null; }

const b64url = buf => Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
let cachedToken = null, cachedUntil = 0;
async function accessToken() {
  if (!svc) return null;
  if (cachedToken && Date.now() < cachedUntil) return cachedToken;
  const now = Math.floor(Date.now() / 1000);
  const unsigned = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' })) + '.' +
    b64url(JSON.stringify({
      iss: svc.client_email, scope: 'https://www.googleapis.com/auth/firebase.messaging',
      aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600,
    }));
  const sig = crypto.createSign('RSA-SHA256').update(unsigned).sign(svc.private_key);
  const jwt = unsigned + '.' + b64url(sig);
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: 'grant_type=' + encodeURIComponent('urn:ietf:params:oauth:grant-type:jwt-bearer') + '&assertion=' + jwt,
  });
  const data = await res.json().catch(() => ({}));
  if (!data.access_token) throw new Error('FCM token failed: ' + JSON.stringify(data).slice(0, 200));
  cachedToken = data.access_token;
  cachedUntil = Date.now() + (data.expires_in || 3600) * 1000 - 60000;
  return cachedToken;
}

// يرسل إشعاراً لكل أجهزة اللاعب المسجلة. يرجع عدد الأجهزة اللي وصلها.
// التوكنات الميتة تُحذف من حساب اللاعب.
async function notify(u, title, body) {
  if (!svc || !u || !Array.isArray(u.pushTokens) || !u.pushTokens.length) return 0;
  let sent = 0;
  try {
    const token = await accessToken();
    const dead = [];
    for (const deviceToken of u.pushTokens.slice(0, 5)) {
      const res = await fetch('https://fcm.googleapis.com/v1/projects/' + svc.project_id + '/messages:send', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: {
            token: deviceToken,
            notification: { title, body },
            android: { priority: 'high', notification: { sound: 'default' } },
          },
        }),
      });
      if (res.ok) sent++;
      else {
        const data = await res.json().catch(() => ({}));
        const status = data && data.error && data.error.status;
        if (status === 'UNREGISTERED' || status === 'INVALID_ARGUMENT') dead.push(deviceToken);
      }
    }
    if (dead.length) u.pushTokens = u.pushTokens.filter(t => !dead.includes(t));
  } catch (e) { console.error('push error:', e.message); }
  return sent;
}

module.exports = { notify, configured: () => !!svc };
