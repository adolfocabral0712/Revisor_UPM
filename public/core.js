export function norm(v) {
  return String(v ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .trim().replace(/\s+/g, " ").toUpperCase();
}

export function number(v) {
  if (v === null || v === undefined || String(v).trim() === "") return null;
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  let s = String(v).trim().replace(/\s/g, "");
  if (!/^[+-]?[\d.,]+$/.test(s)) return null;
  if (s.includes(",") && s.includes(".")) {
    const decimal = s.lastIndexOf(",") > s.lastIndexOf(".") ? "," : ".";
    const thousands = decimal === "," ? "." : ",";
    s = s.split(thousands).join("").replace(decimal, ".");
  } else s = s.replace(",", ".");
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export function day(v) {
  if (v instanceof Date && !isNaN(v)) return v.toISOString().slice(0, 10);
  if (typeof v === "number" && v >= 61 && v < 2958466)
    return new Date(Date.UTC(1899, 11, 30) + Math.floor(v) * 86400000).toISOString().slice(0,10);
  const s = String(v ?? "").trim();
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})(?:$|[ T])/);
  let y, mo, d;
  if (m) [, y, mo, d] = m;
  else {
    m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:$|\s)/);
    if (!m) return null;
    [, d, mo, y] = m;
  }
  const date = new Date(Date.UTC(+y, +mo - 1, +d));
  if (date.getUTCFullYear() !== +y || date.getUTCMonth() !== +mo - 1 || date.getUTCDate() !== +d) return null;
  return date.toISOString().slice(0,10);
}

export function id(v) {
  if (typeof v === "number" && Number.isSafeInteger(v)) return String(v);
  return String(v ?? "").trim().replace(/^(\d+)\.0+$/, "$1");
}

export const defaultAliases = {
  origen: {
    "Santa Teresa 2025 - UPM Paso de los Toros": "Santa Teresa"
  },
  producto: {
    "Grandis 7.20 Certificado": "Grandis 7,20",
    "Dunnii 7.20 Certificado": "Dunnii 7,20",
    "Viminalis 7.20 Certificado": "Viminalis 7,20",
    "Maidenni 7.20 Certificado": "Maidenii 7,20",
    "Globulus 7.20 FSC": "Globulus 7,20",
    "Grandis 7.20 Controlado": "Grandis 7,20",
    "Grandis 5.80 FSC": "Grandis 5,80",
    "Maidenni 7.20 FSC": "Maidenii 7,20",
    "Dunnii 7.20 FSC": "Dunnii 7,20",
    "Dunnii 7.20 Controlado": "Dunnii 7,20"
  }
};

export function canonical(v, aliases = {}) {
  let key = norm(v);
  const map = new Map(Object.entries(aliases).map(([a,b]) => [norm(a), norm(b)]));
  const seen = new Set();
  while (map.has(key) && !seen.has(key)) {
    seen.add(key);
    key = map.get(key);
  }
  return key;
}

export const fields = [
  ["fecha", "Fecha", "date"], ["producto", "Producto", "text"],
  ["origen", "Origen", "text"], ["bruto", "Bruto", "number"],
  ["tara", "Tara", "number"], ["neto", "Toneladas netas", "number"],
  ["matricula", "Matrícula", "text"], ["mcs", "MCS", "number"],
  ["densidad", "Densidad", "number"]
];

export function compare(row, matches, options) {
  if (!/^\d{1,20}$/.test(row.numero))
    return { row, status: "NUMERO INVALIDO", checks: [] };
  if (!matches?.length) return { row, status: "NO ENCONTRADO", checks: [] };
  if (matches.length > 1) return { row, status: "DUPLICADO SISTEMA", checks: [], matches };
  const sys = matches[0];
  const checks = [];
  for (const [key, label, type] of fields) {
    if ((key === "mcs" || key === "densidad") && !options.optional?.includes(key)) continue;
    const a = row[key], b = sys[key];
    let ok = false, delta = null, missing = false;
    if (type === "date") {
      const x = day(a), y = day(b);
      missing = !x || !y; ok = !missing && x === y;
    } else if (type === "number") {
      const x = number(a), y = number(b);
      missing = x === null || y === null;
      if (!missing) {
        delta = Math.round((x - y) * 1e9) / 1e9;
        const tol = key === "densidad" ? options.density : options.tolerance;
        ok = Math.abs(delta) <= tol + 1e-9;
      }
    } else {
      const x = key === "matricula" ? norm(a).replace(/\s/g,"") : canonical(a, options.aliases?.[key]);
      const y = key === "matricula" ? norm(b).replace(/\s/g,"") : canonical(b, options.aliases?.[key]);
      missing = !x || !y; ok = !missing && x === y;
    }
    checks.push({ key, label, excel: a, sistema: b, delta, status: missing ? "SIN DATO" : ok ? "OK" : "DIFERENCIA" });
  }
  return { row, sys, checks, status: checks.every(c => c.status === "OK") ? "CORRECTO" : "REVISAR" };
}

// El acumulado del sistema usa una sola coincidencia por número de UPM.
// Los números repetidos en la planilla quedan fuera de la suma comparable.
export function volumes(results) {
  const counts = new Map();
  for (const r of results) counts.set(r.row.numero, (counts.get(r.row.numero) || 0) + 1);
  const groups = new Map();
  let upm = 0, fas = 0, upmCount = 0, fasCount = 0, pairedUpm = 0, pairedFas = 0;
  for (const r of results) {
    if (counts.get(r.row.numero) !== 1 || r.status === "NUMERO INVALIDO") continue;
    const a = number(r.row.mcs);
    const b = r.sys ? number(r.sys.mcs) : null;
    const key = JSON.stringify([day(r.row.fecha) || "Sin fecha", norm(r.row.origen), norm(r.row.producto)]);
    if (!groups.has(key)) groups.set(key, {
      fecha: day(r.row.fecha) || "Sin fecha", origen: r.row.origen, producto: r.row.producto,
      viajes: 0, upm: 0, fas: 0, upmCount: 0, fasCount: 0, pairedUpm: 0, pairedFas: 0, pairedCount: 0
    });
    const g = groups.get(key); g.viajes++;
    if (a !== null) { g.upm += a; g.upmCount++; upm += a; upmCount++; }
    if (b !== null) { g.fas += b; g.fasCount++; fas += b; fasCount++; }
    if (a !== null && b !== null) {
      g.pairedUpm += a; g.pairedFas += b; g.pairedCount++;
      pairedUpm += a; pairedFas += b;
    }
  }
  return { groups: [...groups.values()].sort((a,b) => a.fecha.localeCompare(b.fecha)),
    upm, fas, upmCount, fasCount, pairedUpm, pairedFas };
}
