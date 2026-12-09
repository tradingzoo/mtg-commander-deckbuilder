// TEMPORARY (preview only, removed before merge): which Shopify URLs answer from Vercel's servers.
import { send } from './_lib.js';
import { USER_AGENT } from './_lib.js';
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const HOSTS = [['https://1stpickhs-onlineshop.com', 'mtg-sealed-product'], ['https://power9cardstore.com', 'mtg-sealed'], ['https://bigbearcards.com', 'mtg-sealed'], ['https://raptorgames.com', 'magic-the-gathering']];
export default async function handler(req, res) {
  const out = [];
  for (const [base, h] of HOSTS) {
    for (const path of [`/collections/${h}/products.json?limit=250&page=1`, `/collections/${h}/products.json?limit=50&page=1`, `/collections/${h}`, `/search/suggest.json?q=booster&resources[type]=product&resources[limit]=10`, `/collections/${h}.atom`, `/products.json?limit=1`, `/search?q=booster&type=product`, `/sitemap.xml`, `/collections/${h}/products.json?limit=250&page=1`]) {
      const t = Date.now();
      try {
        const r = await fetch(base + path, { headers: { 'User-Agent': USER_AGENT, Accept: path.includes('.json') ? 'application/json' : 'text/html' } });
        const body = await r.text();
        out.push({ url: base + path, status: r.status, ms: Date.now() - t, retryAfter: r.headers.get('retry-after'), server: r.headers.get('server'), bytes: body.length, head: body.slice(0, 120) });
      } catch (e) { out.push({ url: base + path, error: String(e), ms: Date.now() - t }); }
      await sleep(400);
    }
  }
  send(res, 200, { at: new Date().toISOString(), region: process.env.VERCEL_REGION || null, out });
}
