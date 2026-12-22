import { createClient } from 'npm:@supabase/supabase-js@2.119.2';
import { BANDAS } from './bandas.ts';
import { type Setlist, ultimo } from './logica.ts';

// Latest setlist per band, from the official setlist.fm API (https://api.setlist.fm).
// Terms: non-commercial use, visible credit with the link they return and no nofollow,
// only short-lived copies, and the key (secret SETLISTFM_KEY) never leaves this server.
const FRESCO = 6 * 3600e3, MAXIMO = 24 * 3600e3;
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'GET, OPTIONS' };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, 'Content-Type': 'application/json' } });
const espera = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function pedir(mbid: string, key: string): Promise<Setlist | null> {
  const r = await fetch(`https://api.setlist.fm/rest/1.0/artist/${mbid}/setlists?p=1`, {
    headers: { 'x-api-key': key, Accept: 'application/json', 'Accept-Language': 'es' },
    signal: AbortSignal.timeout(8000),
  });
  if (r.status === 404) { await r.body?.cancel(); return null; } // band without setlists
  if (!r.ok) { await r.body?.cancel(); throw new Error('setlist.fm ' + r.status); }
  const hoy = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Santiago' });
  return ultimo(await r.json(), hoy);
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'GET') return json({ error: 'metodo' }, 405);
  const key = Deno.env.get('SETLISTFM_KEY');
  if (!key) return json({ error: 'sin clave' }, 503);
  // Only bands on the list are looked up, so nobody can spend the daily quota with other names.
  const pedidas = [...new Set(new URL(req.url).searchParams.getAll('b'))].filter((b) => Object.hasOwn(BANDAS, b)).slice(0, 8);
  if (!pedidas.length) return json({ bandas: {} });

  const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
  const ahora = Date.now();
  await sb.from('setlist_cache').delete().lt('visto', new Date(ahora - MAXIMO).toISOString());
  const { data: filas } = await sb.from('setlist_cache').select('mbid,data,visto').in('mbid', pedidas.map((b) => BANDAS[b]));
  const cache = new Map((filas || []).map((f: any) => [f.mbid, f]));

  const bandas: Record<string, Setlist | null> = {};
  let llamadas = 0;
  for (const b of pedidas) {
    const mbid = BANDAS[b], c: any = cache.get(mbid);
    if (c && ahora - Date.parse(c.visto) < FRESCO) { bandas[b] = c.data; continue; }
    try {
      if (llamadas++) await espera(550); // their limit is about 2 calls per second
      // One retry: they answer 429 now and then when two people open a concert at the same time
      const data = await pedir(mbid, key).catch(async () => { await espera(1100); return pedir(mbid, key); });
      await sb.from('setlist_cache').upsert({ mbid, data, visto: new Date().toISOString() });
      bandas[b] = data;
    } catch (e) {
      console.error(b, e);
      bandas[b] = c ? c.data : null; // a copy under 24 h old is better than nothing
    }
  }
  return json({ bandas });
});
