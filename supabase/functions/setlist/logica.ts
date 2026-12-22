// Pure helpers, kept apart from the server so they can be tested without network.
export type Tema = { n: string; cover?: string; cinta?: boolean; nota?: string };
export type Bloque = { t: string; temas: Tema[] };
export type Setlist = { fecha: string; lugar: string; ciudad: string; pais: string; gira: string; url: string; bloques: Bloque[] };

/** setlist.fm dates come as dd-MM-yyyy. */
export function iso(d: string): string {
  const m = /^(\d{2})-(\d{2})-(\d{4})$/.exec(d || '');
  return m ? `${m[3]}-${m[2]}-${m[1]}` : '';
}

/** Latest show that already happened and has songs loaded. Fans add empty pages for future or recent shows. */
export function ultimo(resp: any, hoy: string): Setlist | null {
  const desde = (Number(hoy.slice(0, 4)) - 3) + hoy.slice(4); // older than 3 years says nothing about the tour
  let best: any = null, bf = '';
  for (const s of resp?.setlist || []) {
    const f = iso(s.eventDate);
    if (!f || f > hoy || f < desde || f <= bf) continue;
    const temas = (s.sets?.set || []).flatMap((x: any) => x.song || []);
    if (!temas.some((x: any) => x.name && !x.tape)) continue;
    best = s; bf = f;
  }
  if (!best) return null;
  const url = /^https:\/\/www\.setlist\.fm\//.test(best.url || '') ? best.url : 'https://www.setlist.fm/';
  return {
    fecha: bf,
    lugar: best.venue?.name || '',
    ciudad: best.venue?.city?.name || '',
    pais: best.venue?.city?.country?.name || '',
    gira: best.tour?.name || '',
    url,
    bloques: (best.sets?.set || []).map((x: any) => ({
      t: x.encore ? 'Bis' + (x.encore > 1 ? ' ' + x.encore : '') : (x.name || ''),
      temas: (x.song || []).filter((t: any) => t.name).map((t: any) => ({
        n: t.name,
        ...(t.cover?.name ? { cover: t.cover.name } : {}),
        ...(t.tape ? { cinta: true } : {}),
        ...(t.info ? { nota: t.info } : {}),
      })),
    })).filter((b: Bloque) => b.temas.length),
  };
}
