// Sends notices to the Android app through Firebase Cloud Messaging (HTTP v1).
export type Cuenta = { project_id: string; client_email: string; private_key: string };
export type Aviso = { titulo: string; texto: string; url: string; tema: string };

const b64 = (d: string | ArrayBuffer) => {
  const bytes = typeof d === "string" ? new TextEncoder().encode(d) : new Uint8Array(d);
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};

export async function permiso(c: Cuenta, ahora = Math.floor(Date.now() / 1000)): Promise<string> {
  const der = Uint8Array.from(atob(c.private_key.replace(/-----[^-]+-----|\s/g, "")), (x) => x.charCodeAt(0));
  const key = await crypto.subtle.importKey("pkcs8", der, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
  const jwt = b64(JSON.stringify({ alg: "RS256", typ: "JWT" })) + "." + b64(JSON.stringify({
    iss: c.client_email,
    scope: "https://www.googleapis.com/auth/firebase.messaging",
    aud: "https://oauth2.googleapis.com/token",
    iat: ahora,
    exp: ahora + 3600,
  }));
  const firma = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(jwt));
  const r = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: jwt + "." + b64(firma) }),
  });
  if (!r.ok) throw new Error("Firebase no aceptó la llave (" + r.status + ")");
  return (await r.json()).access_token;
}

// "muerto" means the app was removed or the token replaced, so the row can be deleted.
export async function enviar(c: Cuenta, acceso: string, token: string, a: Aviso): Promise<"ok" | "falla" | "muerto"> {
  const r = await fetch(`https://fcm.googleapis.com/v1/projects/${c.project_id}/messages:send`, {
    method: "POST",
    headers: { Authorization: "Bearer " + acceso, "Content-Type": "application/json" },
    body: JSON.stringify({
      message: {
        token,
        notification: { title: a.titulo, body: a.texto },
        data: { url: a.url },
        android: { ttl: "86400s", notification: { tag: a.tema, channel_id: "avisos" } },
      },
    }),
  });
  if (r.ok) return "ok";
  const d = await r.json().catch(() => ({}));
  const codigos = (d?.error?.details || []).map((x: { errorCode?: string }) => x.errorCode);
  return codigos.includes("UNREGISTERED") ? "muerto" : "falla";
}
