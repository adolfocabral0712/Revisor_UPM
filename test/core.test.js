import test from "node:test";
import assert from "node:assert/strict";
import { day, number, compare, defaultAliases, volumes } from "../public/core.js";

const options = { tolerance: 0.01, density: 0.001, aliases: defaultAliases, optional: [] };
const upm = { numero:"322061", fecha:new Date("2026-11-27T00:00:00Z"),
  producto:"Dunnii 7.20 Certificado", origen:"SANTA TERESA", bruto:45.74,
  tara:14.64, neto:31.1, matricula:"NTP5100" };
const fas = { remito:"251766", numero:"322061", fecha:"2026-11-27",
  producto:"Dunnii 7,20", origen:"Santa Teresa 2025 - UPM Paso de los Toros",
  bruto:"45.74", tara:"14.64", neto:"31.1", matricula:"NTP5100" };

test("tres formatos de fecha y fecha inválida", () => {
  assert.equal(day(upm.fecha), "2026-11-27");
  assert.equal(day("27/11/2026"), "2026-11-27");
  assert.equal(day("2026-11-27 14:20:00"), "2026-11-27");
  assert.equal(day("31/02/2026"), null);
});
test("números y vacíos", () => {
  assert.equal(number("31,10"), 31.1);
  assert.equal(number("1.234,56"), 1234.56);
  assert.equal(number(""), null);
  assert.equal(number(null), null);
});
test("ejemplo UPM y FAS coincide", () => {
  assert.equal(compare(upm, [fas], options).status, "CORRECTO");
});
test("diferencias y ausencia de coincidencia", () => {
  assert.equal(compare(upm, [{...fas, neto:"30"}], options).status, "REVISAR");
  assert.equal(compare(upm, [], options).status, "NO ENCONTRADO");
  assert.equal(compare(upm, [fas,fas], options).status, "DUPLICADO SISTEMA");
});
test("MCS compara pares y excluye duplicados", () => {
  const full = compare({...upm,mcs:40}, [{...fas,mcs:"39.5"}], {...options,optional:["mcs"]});
  const dup = {...full, row:{...full.row,numero:"322076"}};
  const v = volumes([full,dup,dup]);
  assert.equal(v.upm,40); assert.equal(v.fas,39.5);
  assert.equal(v.pairedUpm-v.pairedFas,0.5);
});
