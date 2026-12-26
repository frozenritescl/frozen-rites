// Pure rules of the concert notices, without network or database, so they can be tested alone.
export const WEB = "https://frozenritescl.github.io/frozen-rites/";
export type Concierto = { id: string; f: string; b: string; r: string; h: string };
export type Aviso = { titulo: string; texto: string; url: string; tema: string };

/** Date and hour in Chile. */
export function enChile(d: Date): { fecha: string; hora: number } {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", { timeZone: "America/Santiago", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23" })
      .formatToParts(d).map((x) => [x.type, x.value]),
  );
  return { fecha: `${p.year}-${p.month}-${p.day}`, hora: Number(p.hour) };
}

export function sumaDias(fecha: string, n: number): string {
  const d = new Date(fecha + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** The agenda as published in the app. Names come from here and never from what people send. */
export function agenda(html: string): Concierto[] {
  const m = html.match(/^const DATA=(\{.*\});\s*$/m);
  if (!m) throw new Error("no encontré la agenda en la página");
  return JSON.parse(m[1]).cs;
}

export function aviso(tipo: "antes" | "despues" | "salio", c: Concierto): Aviso {
  const b = c.b.length > 50 ? c.b.slice(0, 49) + "…" : c.b;
  const url = `${WEB}#fz-${c.id}`;
  if (tipo === "antes") {
    const hora = /^\d{1,2}:\d{2}/.test(c.h) ? ` Parte a las ${c.h.match(/^\d{1,2}:\d{2}/)![0]}.` : " Revisa la hora en la ticketera.";
    const lugar = /por confirmar/i.test(c.r) ? "" : `${c.r}.`;
    return { titulo: `Mañana: ${b}`, texto: `${lugar}${hora}`.trim(), url: `${WEB}#agenda`, tema: "tocata" };
  }
  if (tipo === "despues") return { titulo: `¿Fuiste a ${b}?`, texto: "Sube tu mejor foto o cuenta cómo estuvo. Con lo que manden ustedes se arma el fanzine de la tocata.", url, tema: "tocata" };
  return { titulo: "Saliste en el fanzine", texto: `Ya está el fanzine de ${b}. Tu página está lista para compartir.`, url, tema: "tocata" };
}
