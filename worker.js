// EXTERNAL wallet — Cloudflare Worker
// Привязки: KV namespace "WALLETS"; секреты: GH_TOKEN, ADMIN_SECRET; переменные: GH_REPO, ALLOWED_ORIGIN
const PRICES = { 30: 99, 60: 179, 120: 299, 9999: 499 };
const DAY = 86400000;
const inflight = new Set();

const enc = new TextEncoder();
async function sha(s) {
  const b = await crypto.subtle.digest('SHA-256', enc.encode(s));
  return [...new Uint8Array(b)].map(v => v.toString(16).padStart(2, '0')).join('');
}
function rndCode(n) {
  const al = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const a = new Uint32Array(n); crypto.getRandomValues(a);
  return [...a].map(v => al[v % al.length]).join('');
}
const genKey = () => { const c = rndCode(8); return 'EXT-' + c.slice(0, 4) + '-' + c.slice(4); };
const genWallet = () => { const c = rndCode(12); return 'W-' + c.slice(0, 4) + '-' + c.slice(4, 8) + '-' + c.slice(8); };
const normWallet = s => String(s || '').trim().toUpperCase();
const WALLET_RE = /^W-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/;

function b64e(s) { const u = enc.encode(s); let t = ''; for (let i = 0; i < u.length; i++) t += String.fromCharCode(u[i]); return btoa(t); }
function b64d(s) { const t = atob(s.replace(/\n/g, '')); const u = new Uint8Array(t.length); for (let i = 0; i < t.length; i++) u[i] = t.charCodeAt(i); return new TextDecoder().decode(u); }

async function ghUpdate(env, file, mutate, msg) {
  const url = `https://api.github.com/repos/${env.GH_REPO}/contents/${file}`;
  const h = { Authorization: 'Bearer ' + env.GH_TOKEN, Accept: 'application/vnd.github+json', 'User-Agent': 'external-wallet' };
  for (let i = 0; i < 5; i++) {
    const r = await fetch(url, { headers: h });
    if (!r.ok) throw new Error('GitHub read ' + r.status);
    const f = await r.json();
    const data = JSON.parse(b64d(f.content) || '{}');
    mutate(data);
    const body = JSON.stringify({ message: msg, content: b64e(JSON.stringify(data, null, file === 'promos.json' ? 2 : 0)), sha: f.sha });
    const p = await fetch(url, { method: 'PUT', headers: h, body });
    if (p.ok) return;
    if (p.status !== 409 && p.status !== 422) throw new Error('GitHub write ' + p.status);
  }
  throw new Error('GitHub conflict');
}

async function getW(env, wallet) {
  const raw = await env.WALLETS.get('w:' + await sha('wallet:' + wallet));
  return raw ? JSON.parse(raw) : null;
}
async function putW(env, wallet, rec) {
  rec.log = (rec.log || []).slice(0, 30);
  await env.WALLETS.put('w:' + await sha('wallet:' + wallet), JSON.stringify(rec));
}

export default {
  async fetch(req, env) {
    const cors = {
      'Access-Control-Allow-Origin': env.ALLOWED_ORIGIN || '*',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
    };
    const json = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { ...cors, 'Content-Type': 'application/json' } });
    if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
    if (req.method !== 'POST') return json({ error: 'POST only' }, 405);
    let b;
    try { b = await req.json(); } catch { return json({ error: 'Неверный запрос' }, 400); }
    const path = new URL(req.url).pathname;

    try {
      if (path === '/wallet/create') {
        const wallet = genWallet();
        await putW(env, wallet, { balance: 0, created: Date.now(), log: [] });
        return json({ wallet, balance: 0 });
      }

      if (path === '/wallet/balance') {
        const wallet = normWallet(b.wallet);
        if (!WALLET_RE.test(wallet)) return json({ error: 'Неверный код кошелька' }, 400);
        const rec = await getW(env, wallet);
        if (!rec) return json({ error: 'Кошелёк не найден' }, 404);
        return json({ balance: rec.balance, log: (rec.log || []).slice(0, 10) });
      }

      if (path === '/check') {
        const key = String(b.key || '').trim().toUpperCase();
        if (!/^EXT-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(key)) return json({ ok: false });
        const v = await env.WALLETS.get('k:' + await sha('nv:' + key));
        if (v === null) return json({ ok: false });
        const exp = Number(v);
        if (exp === 0) return json({ ok: true, forever: true });
        if (exp > Date.now()) return json({ ok: true, expiry: exp });
        return json({ ok: false, expired: true, expiry: exp });
      }

      if (path === '/buy') {
        const wallet = normWallet(b.wallet);
        const days = Number(b.days);
        const price = PRICES[days];
        if (!WALLET_RE.test(wallet)) return json({ error: 'Неверный код кошелька' }, 400);
        if (!price) return json({ error: 'Неверный тариф' }, 400);
        if (inflight.has(wallet)) return json({ error: 'Подождите, предыдущая операция ещё идёт' }, 429);
        inflight.add(wallet);
        try {
          const rec = await getW(env, wallet);
          if (!rec) return json({ error: 'Кошелёк не найден' }, 404);
          if (rec.balance < price) return json({ error: 'Недостаточно средств', balance: rec.balance, price }, 402);
          rec.balance = +(rec.balance - price).toFixed(2);
          await putW(env, wallet, rec);
          const key = genKey();
          const hash = await sha('nv:' + key);
          const expiry = days === 9999 ? 0 : Date.now() + days * DAY;
          try {
            await ghUpdate(env, 'keys.json', d => { d[hash] = expiry; }, 'wallet: key ' + days);
            await env.WALLETS.put('k:' + hash, String(expiry));
          } catch (e) {
            rec.balance = +(rec.balance + price).toFixed(2);
            await putW(env, wallet, rec);
            return json({ error: 'Не удалось выдать ключ, деньги возвращены. Попробуйте позже.' }, 502);
          }
          const promo = String(b.promo || '').trim().toUpperCase();
          if (/^[A-Z0-9_-]{3,20}$/.test(promo)) {
            try {
              await ghUpdate(env, 'promos.json', d => {
                const p = d[promo];
                if (!p) return;
                p.balance = +((Number(p.balance) || 0) + price * (Number(p.percent) || 1) / 100).toFixed(2);
                p.uses = (Number(p.uses) || 0) + 1;
              }, 'wallet: promo ' + promo);
            } catch (e) { /* бонус партнёру можно начислить вручную */ }
          }
          rec.log = [{ t: Date.now(), type: 'buy', days, amount: -price }, ...(rec.log || [])];
          await putW(env, wallet, rec);
          return json({ key, expiry, balance: rec.balance });
        } finally { inflight.delete(wallet); }
      }

      if (path === '/admin/credit') {
        if (!env.ADMIN_SECRET || String(b.secret || '') !== env.ADMIN_SECRET) return json({ error: 'Нет доступа' }, 403);
        const wallet = normWallet(b.wallet);
        const amount = Number(b.amount);
        if (!WALLET_RE.test(wallet)) return json({ error: 'Неверный код кошелька' }, 400);
        if (!Number.isFinite(amount) || amount === 0 || Math.abs(amount) > 100000) return json({ error: 'Неверная сумма' }, 400);
        const rec = await getW(env, wallet);
        if (!rec) return json({ error: 'Кошелёк не найден' }, 404);
        rec.balance = +(rec.balance + amount).toFixed(2);
        rec.log = [{ t: Date.now(), type: amount > 0 ? 'topup' : 'adjust', amount }, ...(rec.log || [])];
        await putW(env, wallet, rec);
        return json({ balance: rec.balance });
      }

      return json({ error: 'Not found' }, 404);
    } catch (e) {
      return json({ error: e.message || 'Ошибка сервера' }, 500);
    }
  },
};
