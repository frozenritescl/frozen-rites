// node --experimental-strip-types --test supabase/pruebas/avisos-tocata.test.ts
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { agenda, aviso, enChile, sumaDias } from "../functions/avisos-tocata/logica.ts";

test("hora de Chile en verano y en invierno", () => {
  assert.deepEqual(enChile(new Date("2027-01-09T14:05:00Z")), { fecha: "2027-01-09", hora: 11 });
  assert.deepEqual(enChile(new Date("2027-06-08T15:05:00Z")), { fecha: "2027-06-08", hora: 11 });
  assert.deepEqual(enChile(new Date("2027-01-09T02:30:00Z")), { fecha: "2027-01-08", hora: 23 });
});
test("días antes y después, con cambio de mes", () => {
  assert.equal(sumaDias("2027-01-31", 1), "2027-02-01");
  assert.equal(sumaDias("2027-03-01", -1), "2027-02-28");
});
test("lee la agenda publicada y arma los avisos", () => {
  const c = agenda(readFileSync(new URL("../../index.html", import.meta.url), "utf8")).find((x) => x.id === "c-2027-01-08-necrosis-the-search-tour")!;
  assert.equal(aviso("antes", c).texto, "Teatro Cariola. Parte a las 19:00.");
  assert.match(aviso("despues", c).url, /#fz-c-2027-01-08-necrosis-the-search-tour$/);
  assert.equal(aviso("antes", { ...c, h: "Por confirmar", r: "Por confirmar" }).texto, "Revisa la hora en la ticketera.");
});
