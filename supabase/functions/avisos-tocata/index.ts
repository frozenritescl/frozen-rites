// Notices around each concert:
//   diario  called by the database clock (fanzine-cron.sql). At 11:00 in Chile it writes to whoever marked "Voy":
//           the day before, as a reminder, and the day after, asking for their part of the fanzine.
//           Safe to be called by anyone: it takes no data, only works at that hour and never repeats a notice.
//   salio   admin only, when an issue is published: tells its authors.
import { createClient } from "npm:@supabase/supabase-js@2.119.2";
import webpush from "npm:web-push@3.6.7";
import { type Cuenta, enviar, permiso } from "./fcm.ts";
import { agenda, type Aviso, aviso, type Concierto, enChile, sumaDias, WEB } from "./logica.ts";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (d: unknown, s = 200) => new Response(JSON.stringify(d), { status: s, headers: { ...cors, "Content-Type": "application/json" } });
const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });

type Fila = { endpoint: string; sub: { fcm?: string } & webpush.PushSubscription };

async function mandar(uids: string[], a: Aviso) {
  if (!uids.length) return { enviados: 0, fallidos: 0 };
  let q = admin.from("push_subs").select("endpoint,sub").in("uid", uids);
  q = q.contains("temas", ["conciertos"]);
  const { data, error } = await q;
  if (error) throw error;
  const subs = (data || []) as Fila[];
  const web = subs.some((s) => !s.sub.fcm);
  if (web) {
    const { data: k, error: e } = await admin.from("push_keys").select("public_key,private_key").eq("id", 1).single();
    if (e) throw e;
    webpush.setVapidDetails("mailto:frozenritescl@gmail.com", k.public_key, k.private_key);
  }
  let cuenta: Cuenta | null = null, acceso = "";
  if (subs.some((s) => s.sub.fcm)) {
    try {
      cuenta = JSON.parse(Deno.env.get("FCM_SERVICE_ACCOUNT") || "null");
      if (cuenta) acceso = await permiso(cuenta);
    } catch (e) {
      console.error("Firebase:", (e as Error).message);
    }
  }
  const payload = JSON.stringify({ title: a.titulo, body: a.texto, url: a.url, tag: a.tema });
  let enviados = 0, fallidos = 0;
  const muertos: string[] = [];
  await Promise.all(subs.map(async (s) => {
    try {
      if (s.sub.fcm) {
        const r = cuenta && acceso ? await enviar(cuenta, acceso, s.sub.fcm, a) : "falla";
        if (r === "ok") enviados++;
        else fallidos++;
        if (r === "muerto") muertos.push(s.endpoint);
        return;
      }
      await webpush.sendNotification(s.sub, payload, { TTL: 43200 });
      enviados++;
    } catch (e) {
      fallidos++;
      const c = (e as { statusCode?: number }).statusCode;
      if (c === 404 || c === 410) muertos.push(s.endpoint);
    }
  }));
  if (muertos.length) await admin.from("push_subs").delete().in("endpoint", muertos);
  return { enviados, fallidos };
}

// The first call that writes the row sends the notice; any other one finds it and does nothing.
async function unaVez(c: Concierto, tipo: "antes" | "despues" | "salio", uids: string[]) {
  const { error } = await admin.from("tocata_avisos").insert({ conc: c.id, tipo });
  if (error) {
    if (error.code === "23505") return { enviados: 0, fallidos: 0, repetido: true };
    throw error;
  }
  const r = await mandar([...new Set(uids)], aviso(tipo, c));
  await admin.from("tocata_avisos").update({ enviados: r.enviados }).eq("conc", c.id).eq("tipo", tipo);
  return r;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const body = await req.json().catch(() => ({}));

    if (body.action === "diario") {
      const { fecha, hora } = enChile(new Date());
      if (hora !== 11 && hora !== 12) return json({ nada: "fuera de hora" });
      const r = await fetch(WEB + "index.html", { cache: "no-cache" });
      if (!r.ok) throw new Error("la agenda no respondió (" + r.status + ")");
      const cs = agenda(await r.text());
      const hecho: Record<string, unknown> = {};
      for (const [tipo, dia] of [["antes", sumaDias(fecha, 1)], ["despues", sumaDias(fecha, -1)]] as const) {
        for (const c of cs.filter((x) => x.f === dia)) {
          const { data, error } = await admin.from("docs").select("uid").eq("col", "voy").eq("data->>item", c.id);
          if (error) throw error;
          if (data.length) hecho[tipo + " " + c.id] = await unaVez(c, tipo, data.map((x) => x.uid));
        }
      }
      return json({ hecho });
    }

    if (body.action === "salio") {
      const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
      const { data: u } = await admin.auth.getUser(token);
      if (!u?.user) return json({ error: "Sin sesión" }, 401);
      const { data: adm } = await admin.from("admins").select("uid").eq("uid", u.user.id).maybeSingle();
      if (!adm) return json({ error: "Solo el administrador puede enviar avisos" }, 403);
      const { data: z } = await admin.from("docs").select("data").eq("col", "fanzines").eq("id", String(body.conc)).maybeSingle();
      if (!z) return json({ error: "Ese fanzine no está publicado" }, 404);
      const { data, error } = await admin.from("docs").select("uid").eq("col", "fanzine").in("id", z.data.items);
      if (error) throw error;
      return json(await unaVez({ id: String(body.conc), f: z.data.f, b: z.data.b, r: z.data.r, h: "" }, "salio", data.map((x) => x.uid)));
    }
    return json({ error: "Acción desconocida" }, 400);
  } catch (e) {
    console.error(e);
    return json({ error: String((e as Error).message || e) }, 500);
  }
});
