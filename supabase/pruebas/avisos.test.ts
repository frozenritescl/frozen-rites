// deno test --allow-env --allow-net supabase/pruebas/avisos.test.ts   (nothing leaves the machine: fetch is replaced)
import assert from "node:assert/strict";

const par = await crypto.subtle.generateKey({ name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["sign", "verify"]) as CryptoKeyPair;
const pem = "-----BEGIN PRIVATE KEY-----\n" + btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.exportKey("pkcs8", par.privateKey)))) + "\n-----END PRIVATE KEY-----\n";
const cuenta = JSON.stringify({ project_id: "frozen-prueba", client_email: "robot@prueba", private_key: pem });

let subs: unknown[] = [], usuario = "admin", llaveMala = false;
let enviados: Record<string, any>[] = [], borrados: string[] = [], log: Record<string, unknown> | null = null;
const si = (d: unknown, status = 200) => new Response(JSON.stringify(d), { status, headers: { "Content-Type": "application/json" } });

globalThis.fetch = (async (entrada: RequestInfo | URL, init?: RequestInit) => {
  const r = new Request(entrada as RequestInfo, init), u = new URL(r.url), donde = u.host + u.pathname;
  if (donde.endsWith("/auth/v1/user")) return si({ id: usuario, aud: "authenticated" });
  if (donde.endsWith("/admins")) return si(u.searchParams.get("uid") === "eq.admin" ? [{ uid: "admin" }] : []);
  if (donde.endsWith("/push_keys")) return si([llaves]);
  if (donde.endsWith("/push_log")) { log = await r.json(); return si(null, 201); }
  if (donde.endsWith("/push_subs")) {
    if (r.method === "DELETE") { borrados.push(u.searchParams.get("endpoint")!); return si([]); }
    return si(subs);
  }
  if (donde === "oauth2.googleapis.com/token") {
    if (llaveMala) return si({ error: "invalid_grant" }, 400);
    const [h, p, f] = String((await r.formData()).get("assertion")).split(".");
    const crudo = Uint8Array.from(atob(f.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
    assert.ok(await crypto.subtle.verify("RSASSA-PKCS1-v1_5", par.publicKey, crudo, new TextEncoder().encode(h + "." + p)), "la firma es válida");
    return si({ access_token: "pase" });
  }
  if (donde === "fcm.googleapis.com/v1/projects/frozen-prueba/messages:send") {
    assert.equal(r.headers.get("authorization"), "Bearer pase");
    const { message } = await r.json(); enviados.push(message);
    if (message.token === "desinstalada") return si({ error: { status: "NOT_FOUND", details: [{ errorCode: "UNREGISTERED" }] } }, 404);
    if (message.token === "saturada") return si({ error: { status: "UNAVAILABLE", details: [{ errorCode: "UNAVAILABLE" }] } }, 503);
    return si({ name: "ok" });
  }
  throw new Error("pedido inesperado: " + donde);
}) as typeof fetch;

Deno.env.set("SUPABASE_URL", "http://supabase.prueba");
Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", "x");
const webpush = (await import("npm:web-push@3.6.7")).default;
const vapid = webpush.generateVAPIDKeys(), llaves = { public_key: vapid.publicKey, private_key: vapid.privateKey };
let atiende!: (r: Request) => Promise<Response>;
Deno.serve = ((f: typeof atiende) => { atiende = f; }) as unknown as typeof Deno.serve;
await import("../functions/avisos/index.ts");

const fcm = (t: string) => ({ endpoint: "fcm:" + t, sub: { fcm: t, plataforma: "android" } });
async function manda(opciones: { conLlave?: boolean } = {}) {
  enviados = []; borrados = []; log = null;
  opciones.conLlave === false ? Deno.env.delete("FCM_SERVICE_ACCOUNT") : Deno.env.set("FCM_SERVICE_ACCOUNT", cuenta);
  const r = await atiende(new Request("http://f", {
    method: "POST", headers: { Authorization: "Bearer sesion" },
    body: JSON.stringify({ action: "send", tema: "conciertos", titulo: "Emperor en Chile", texto: "23 de abril", url: "https://frozenritescl.github.io/frozen-rites/#agenda" }),
  }));
  return [r.status, await r.json()];
}

Deno.test("manda a la app y borra solo los teléfonos que ya no la tienen", async () => {
  subs = [fcm("viva"), fcm("desinstalada"), fcm("saturada")];
  assert.deepEqual(await manda(), [200, { enviados: 1, fallidos: 2, eliminados: 1 }]);
  assert.match(borrados[0], /fcm:desinstalada/); assert.doesNotMatch(borrados[0], /saturada/);
  assert.deepEqual(enviados[0].notification, { title: "Emperor en Chile", body: "23 de abril" });
  assert.equal(enviados[0].data.url, "https://frozenritescl.github.io/frozen-rites/#agenda");
  assert.equal(log!.enviados, 1);
});
Deno.test("sin Firebase, o con la llave mala, no se cae ni borra a nadie", async () => {
  subs = [fcm("viva")];
  assert.deepEqual(await manda({ conLlave: false }), [200, { enviados: 0, fallidos: 1, eliminados: 0 }]);
  llaveMala = true;
  assert.deepEqual(await manda(), [200, { enviados: 0, fallidos: 1, eliminados: 0 }]);
  llaveMala = false;
});
Deno.test("alguien que no es administrador no manda avisos", async () => {
  usuario = "otra"; subs = [fcm("viva")];
  assert.equal((await manda())[0], 403); assert.equal(enviados.length, 0);
  usuario = "admin";
});
