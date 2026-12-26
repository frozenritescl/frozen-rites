import { createClient } from "npm:@supabase/supabase-js@2.119.2";
import webpush from "npm:web-push@3.6.7";
import { type Cuenta, enviar, permiso } from "./fcm.ts";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (d: unknown, s = 200) => new Response(JSON.stringify(d), { status: s, headers: { ...cors, "Content-Type": "application/json" } });
const TEMAS = ["conciertos", "rituales", "noticias"];

const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });

async function keys() {
  const { data } = await admin.from("push_keys").select("public_key,private_key").eq("id", 1).maybeSingle();
  if (data) return data;
  const k = webpush.generateVAPIDKeys();
  const row = { id: 1, public_key: k.publicKey, private_key: k.privateKey };
  const { error } = await admin.from("push_keys").insert(row);
  if (error) {
    const again = await admin.from("push_keys").select("public_key,private_key").eq("id", 1).single();
    return again.data!;
  }
  return row;
}

type Fila = { endpoint: string; sub: { fcm?: string } & webpush.PushSubscription };

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const body = await req.json().catch(() => ({}));
    if (body.action === "key") {
      const k = await keys();
      return json({ publicKey: k.public_key });
    }
    if (body.action === "send") {
      const auth = req.headers.get("Authorization") || "";
      const token = auth.replace(/^Bearer\s+/i, "");
      const { data: u } = await admin.auth.getUser(token);
      if (!u?.user) return json({ error: "Sin sesión" }, 401);
      const { data: isAdm } = await admin.from("admins").select("uid").eq("uid", u.user.id).maybeSingle();
      if (!isAdm) return json({ error: "Solo el administrador puede enviar avisos" }, 403);
      const tema = TEMAS.includes(body.tema) ? body.tema : "noticias";
      const titulo = String(body.titulo || "Frozen Rites").slice(0, 80);
      const texto = String(body.texto || "").slice(0, 200);
      const url = typeof body.url === "string" && body.url.startsWith("https://frozenritescl.github.io/") ? body.url : "https://frozenritescl.github.io/frozen-rites/";
      const k = await keys();
      webpush.setVapidDetails("mailto:frozenritescl@gmail.com", k.public_key, k.private_key);
      const { data } = await admin.from("push_subs").select("endpoint,sub").contains("temas", [tema]);
      const subs = (data || []) as Fila[];
      const payload = JSON.stringify({ title: titulo, body: texto, url, tag: tema });

      // Phones with the native app. A Firebase problem must not stop the notices that go to browsers.
      let cuenta: Cuenta | null = null, acceso = "";
      if (subs.some((s) => s.sub.fcm)) {
        try {
          cuenta = JSON.parse(Deno.env.get("FCM_SERVICE_ACCOUNT") || "null");
          if (cuenta) acceso = await permiso(cuenta);
        } catch (e) {
          console.error("Firebase:", (e as Error).message);
        }
      }

      let ok = 0, fail = 0;
      const dead: string[] = [];
      await Promise.all(subs.map(async (s) => {
        try {
          if (s.sub.fcm) {
            const r = cuenta && acceso ? await enviar(cuenta, acceso, s.sub.fcm, { titulo, texto, url, tema }) : "falla";
            if (r === "ok") ok++;
            else fail++;
            if (r === "muerto") dead.push(s.endpoint);
            return;
          }
          await webpush.sendNotification(s.sub, payload, { TTL: 86400 });
          ok++;
        } catch (e) {
          fail++;
          const c = (e as { statusCode?: number }).statusCode;
          if (c === 404 || c === 410) dead.push(s.endpoint);
        }
      }));
      if (dead.length) await admin.from("push_subs").delete().in("endpoint", dead);
      await admin.from("push_log").insert({ titulo, tema, enviados: ok, fallidos: fail });
      return json({ enviados: ok, fallidos: fail, eliminados: dead.length });
    }
    return json({ error: "Acción desconocida" }, 400);
  } catch (e) {
    return json({ error: String((e as Error).message || e) }, 500);
  }
});
