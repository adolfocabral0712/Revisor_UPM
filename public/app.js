import { norm, number, day, id, defaultAliases, fields, compare, volumes } from "./core.js";

const $ = x => document.getElementById(x);
const headers = {
  numero: ["NUMERO","NRO","NRO REMITO","REMITO","RTO ORIGEN","RECEIPTORIGIN"],
  fecha: ["FECHA","FECHA RTO","FECHA DOCUMENTO TRANSPORTE"], producto: ["ARTICULO","PRODUCTO","RECURSO ARTICULO"],
  origen: ["ORIGEN"], bruto: ["PESO BRUTO","BRUTO","TONS BRUTO"], tara: ["PESO TARA","TARA","TARA CAMION"],
  neto: ["PESO NETO","NETO","TONELADAS","TONS NETO"], matricula: ["MATRICULA","CAMION"],
  mcs: ["MCS","M3","METROS CUBICOS","VOLUMEN MCS","M3 REAL"],
  densidad: ["DENSIDAD","DENSIDAD PROMEDIO","DENSIDAD BASICA"]
};
let book, results = [], options, hasVolume = false, page = 0, busy = false;
const size = 100;
$("aliases").value = JSON.stringify(defaultAliases, null, 2);
function value(cell) {
  const v = cell.value;
  if (v == null) return null;
  if (v instanceof Date || typeof v !== "object") return v;
  if ("result" in v) return v.result;
  if (v.richText) return v.richText.map(t => t.text).join("");
  if ("text" in v) return v.text;
  return null;
}
function findHeader(ws) {
  let best = null;
  for (let r = 1; r <= Math.min(ws.rowCount, 20); r++) {
    const cols = {};
    ws.getRow(r).eachCell((cell, col) => {
      const h = norm(value(cell));
      for (const [key, names] of Object.entries(headers))
        if (names.includes(h) && !cols[key]) cols[key] = col;
    });
    if (["numero","fecha","producto","origen","neto"].every(k => cols[k]) &&
        (!best || Object.keys(cols).length > Object.keys(best.cols).length)) best = { r, cols };
  }
  return best;
}
function message(t) { $("message").textContent = t; }
$("file").addEventListener("change", async () => {
  book = null; results = []; $("results").hidden = true;
  $("sheet").replaceChildren(); $("sheet").disabled = true; $("run").disabled = true;
  const file = $("file").files[0]; if (!file) return;
  if (file.size > 20 * 1024 * 1024) { message("La planilla supera 20 MB."); return; }
  try {
    message("Leyendo planilla...");
    const b = new ExcelJS.Workbook();
    await b.xlsx.load(await file.arrayBuffer());
    book = b;
    for (const ws of b.worksheets) if (findHeader(ws)) {
      const opt = document.createElement("option"); opt.value = ws.id; opt.textContent = ws.name;
      $("sheet").append(opt);
    }
    const ready = $("sheet").options.length > 0;
    $("sheet").disabled = !ready; $("run").disabled = !ready;
    message(ready ? "Planilla lista para revisar." : "No se encontró una hoja con las columnas requeridas en las primeras 20 filas.");
  } catch { message("No se pudo leer el archivo XLSX."); }
});
function readRows() {
  const ws = book.getWorksheet(Number($("sheet").value));
  const h = findHeader(ws);
  if (ws.rowCount > 20001) throw Error("Máximo 20.000 filas por revisión.");
  const rows = [];
  for (let i = h.r + 1; i <= ws.rowCount; i++) {
    const row = { fila: i };
    for (const [key, col] of Object.entries(h.cols)) row[key] = value(ws.getCell(i, col));
    if (Object.entries(row).every(([k,v]) => k === "fila" || v == null || v === "")) continue;
    row.numero = id(row.numero);
    rows.push(row);
  }
  return { rows, cols: h.cols };
}
$("run").addEventListener("click", async () => {
  if (busy || !book) return;
  busy = true; $("run").disabled = true; $("file").disabled = true; $("sheet").disabled = true;
  $("results").hidden = true;
  try {
    const tol = number($("tol").value), density = number($("dtol").value);
    if (tol === null || density === null || tol < 0 || density < 0) throw Error("Revisá las tolerancias.");
    const aliases = JSON.parse($("aliases").value);
    for (const k of ["origen","producto"]) {
      if (aliases[k] && (typeof aliases[k] !== "object" || Array.isArray(aliases[k]) ||
          Object.values(aliases[k]).some(v => typeof v !== "string"))) throw Error("Equivalencias inválidas.");
    }
    const { rows, cols } = readRows();
    if (!rows.length) throw Error("La hoja no contiene registros.");
    hasVolume = !!cols.mcs;
    options = { tolerance: tol, density, aliases, optional: ["mcs","densidad"].filter(k => cols[k]) };
    const nums = [...new Set(rows.map(r => r.numero).filter(n => /^\d{1,20}$/.test(n)))];
    const system = new Map();
    for (let i = 0; i < nums.length; i += 500) {
      message("Consultando FAS " + Math.min(i + 500, nums.length) + " de " + nums.length + " remitos...");
      const response = await fetch("/api/remitos", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ numeros: nums.slice(i, i + 500) })
      });
      const data = await response.json();
      if (!response.ok) throw Error(data.error || "Error de consulta.");
      for (const s of data.registros) {
        const key = id(s.numero);
        if (!system.has(key)) system.set(key, []);
        system.get(key).push({ ...s, densidad: s[$("densitySource").value] });
      }
    }
    const counts = new Map();
    for (const r of rows) counts.set(r.numero, (counts.get(r.numero) || 0) + 1);
    results = rows.map(r => {
      const out = compare(r, system.get(r.numero), options);
      if (counts.get(r.numero) > 1 && r.numero) out.status = "DUPLICADO EXCEL";
      return out;
    });
    page = 0; render(); $("results").hidden = false;
    message("Revisión terminada. Se procesaron " + rows.length + " filas.");
  } catch (e) { message(e.message || "No se pudo completar la revisión."); }
  finally { busy = false; $("run").disabled = false; $("file").disabled = false; $("sheet").disabled = false; }
});
function el(tag, text, cls) {
  const n = document.createElement(tag); if (text != null) n.textContent = String(text);
  if (cls) n.className = cls; return n;
}
function tone(s) { return s === "CORRECTO" || s === "OK" ? "ok" : s === "REVISAR" || s === "DIFERENCIA" ? "bad" : "warn"; }
function fmt(n) { return n == null ? "—" : Number(n).toLocaleString("es-UY", {minimumFractionDigits:2,maximumFractionDigits:3}); }
function display(v) { return v instanceof Date ? day(v) : v == null || v === "" ? "—" : String(v); }
function render() {
  $("mode").textContent = hasVolume ? "Control con MCS · Se incluyen las comparaciones de las columnas disponibles." :
    "Control de ingresos · Sin columna MCS en la planilla.";
  $("cards").replaceChildren(); $("filter").replaceChildren();
  const statuses = ["CORRECTO","REVISAR","NO ENCONTRADO","DUPLICADO SISTEMA","DUPLICADO EXCEL","NUMERO INVALIDO"];
  const all = el("option","Todos los estados"); all.value = ""; $("filter").append(all);
  for (const status of ["TOTAL", ...statuses]) {
    const count = status === "TOTAL" ? results.length : results.filter(r => r.status === status).length;
    if (status !== "TOTAL" && !count) continue;
    const card = el("div",null,"card " + (status === "TOTAL" ? "" : tone(status)));
    card.append(el("strong", count), el("span", status)); $("cards").append(card);
    if (status !== "TOTAL") { const o = el("option",status); o.value = status; $("filter").append(o); }
  }
  $("volume").hidden = !hasVolume;
  if (hasVolume) {
    const v = volumes(results);
    $("volumeInfo").textContent = "MCS UPM: " + (v.upmCount ? fmt(v.upm) : "sin datos") +
      " · MCS FAS: " + (v.fasCount ? fmt(v.fas) : "sin datos") +
      " · Diferencia en pares con ambos valores: " + (v.pairedCount ? fmt(v.pairedUpm - v.pairedFas) : "sin datos") +
      ". Se excluyen números duplicados o inválidos. FAS incluye solo coincidencias únicas con MCS.";
    $("volumeRows").replaceChildren();
    for (const g of v.groups) {
      const tr = el("tr");
      for (const x of [g.fecha,g.origen,g.producto,g.viajes,g.upmCount ? fmt(g.upm) : "—",
          g.fasCount ? fmt(g.fas) : "—",g.pairedCount ? fmt(g.pairedUpm-g.pairedFas) : "—"]) tr.append(el("td",x));
      $("volumeRows").append(tr);
    }
  }
  $("search").value = ""; draw();
}
function filtered() {
  const s = $("filter").value, q = norm($("search").value);
  return results.filter(r => (!s || r.status === s) &&
    (!q || norm([r.row.numero,r.row.origen,r.row.producto,r.sys?.remito].join(" ")).includes(q)));
}
function controlFields() {
  return [["origen","Origen"],["producto","Producto"],["fecha","Fecha"],
    ["matricula","Matrícula"],["neto","TONS"],
    ...(options?.optional?.includes("mcs") ? [["mcs","MCS"]] : []),
    ...(options?.optional?.includes("densidad") ? [["densidad","Densidad"]] : [])];
}
function checkStatus(r, key) {
  if (r.status.startsWith("DUPLICADO") || r.status === "NUMERO INVALIDO") return "—";
  const c = r.checks.find(c => c.key === key);
  return !c ? "—" : c.status === "DIFERENCIA" ? "REVISAR" : c.status;
}
function reviewFields(r) {
  if (!r.checks.length || r.status.startsWith("DUPLICADO")) return r.status;
  const labels = { origen:"ORIGEN", producto:"PRODUCTO", fecha:"FECHA",
    matricula:"MATRÍCULA", neto:"TONS", bruto:"BRUTO", tara:"TARA", mcs:"MCS", densidad:"DENSIDAD" };
  return r.checks.filter(c => c.status !== "OK").map(c => labels[c.key] || c.label).join(", ") || "—";
}
function draw() {
  const list = filtered();
  page = Math.min(page, Math.max(0, Math.ceil(list.length / size) - 1));
  const columns = controlFields();
  const head = el("tr");
  for (const h of ["Fila","Número UPM","Remito FAS","Revisar", ...columns.map(c => c[1]),"Estado","Detalle"]) head.append(el("th",h));
  $("resultHead").replaceChildren(head);
  $("rows").replaceChildren();
  for (const r of list.slice(page * size, (page + 1) * size)) {
    const tr = el("tr");
    for (const x of [r.row.fila,r.row.numero,r.sys?.remito || "—"]) tr.append(el("td",x));
    const review = el("td");
    review.append(el("span",reviewFields(r),"badge " + (r.status === "CORRECTO" ? "ok" : "bad")));
    tr.append(review);
    for (const [key] of columns) {
      const status = checkStatus(r,key), td = el("td");
      td.append(el("span",status,"badge " + tone(status)));
      tr.append(td);
    }
    const st = el("td"); st.append(el("span",r.status,"badge " + tone(r.status))); tr.append(st);
    const td = el("td",null,"detail");
    const details = el("details"); details.append(el("summary","Ver comparación"));
    if (r.status.includes("DUPLICADO")) details.append(el("p","Revisar las coincidencias antes de validar."));
    for (const c of r.checks) {
      const p = el("p", c.label + " · " + c.status + " | UPM: " + display(c.excel) + " | FAS: " + display(c.sistema));
      if (c.status !== "OK") p.className = tone(c.status);
      details.append(p);
    }
    if (r.matches) for (const s of r.matches) details.append(el("p","Remito FAS: " + display(s.remito) + " · Fecha: " + display(s.fecha)));
    td.append(details); tr.append(td); $("rows").append(tr);
  }
  $("page").textContent = (list.length ? page + 1 : 0) + " / " + Math.ceil(list.length / size) + " · " + list.length + " filas";
  $("prev").disabled = page === 0; $("next").disabled = (page + 1) * size >= list.length;
}
$("filter").onchange = $("search").oninput = () => { page = 0; draw(); };
$("prev").onclick = () => { page--; draw(); };
$("next").onclick = () => { page++; draw(); };
$("export").onclick = async () => {
  try {
    const out = new ExcelJS.Workbook();
    const control = out.addWorksheet("Control por remito");
    const columns = controlFields();
    control.addRow(["Fila","Número UPM","Remito FAS","Revisar", ...columns.map(c => c[1]),"Estado"]);
    for (const r of results) control.addRow([r.row.fila,r.row.numero,r.sys?.remito || "",
      reviewFields(r), ...columns.map(([key]) => checkStatus(r,key)),r.status]);
    control.columns.forEach(c => c.width = 22);
    control.getRow(1).font = { bold:true, color:{argb:"FFFFFFFF"} };
    control.getRow(1).fill = { type:"pattern",pattern:"solid",fgColor:{argb:"FFC65312"} };
    control.views = [{ state:"frozen", ySplit:1 }];
    control.autoFilter = { from:{row:1,column:1}, to:{row:1,column:control.columnCount} };
    const sheet = out.addWorksheet("Detalle");
    sheet.addRow(["Fila","Número UPM","Remito FAS","Estado","Campo","UPM","FAS","Diferencia UPM-FAS","Resultado"]);
    for (const r of results) {
      if (!r.checks.length) sheet.addRow([r.row.fila,r.row.numero,"",r.status,"","","","",""]);
      for (const c of r.checks) sheet.addRow([r.row.fila,r.row.numero,r.sys?.remito || "",r.status,
        c.label,display(c.excel),display(c.sistema),c.delta,c.status]);
    }
    sheet.columns.forEach(c => c.width = 22); sheet.getColumn(5).width = 26;
    sheet.getRow(1).font = { bold:true, color:{argb:"FFFFFFFF"} };
    sheet.getRow(1).fill = { type:"pattern",pattern:"solid",fgColor:{argb:"FFC65312"} };
    sheet.views = [{ state:"frozen", ySplit:1 }];
    if (hasVolume) {
      const vs = out.addWorksheet("Acumulado MCS");
      vs.addRow(["Fecha","Origen UPM","Producto UPM","Viajes","MCS UPM","MCS FAS","Diferencia pares","Pares comparables"]);
      for (const g of volumes(results).groups) vs.addRow([g.fecha,g.origen,g.producto,g.viajes,
        g.upmCount ? g.upm : null,g.fasCount ? g.fas : null,
        g.pairedCount ? g.pairedUpm-g.pairedFas : null,g.pairedCount]);
      vs.columns.forEach(c => c.width = 24); vs.getRow(1).font = { bold:true };
    }
    const blob = new Blob([await out.xlsx.writeBuffer()], {type:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"});
    const url = URL.createObjectURL(blob), a = document.createElement("a");
    a.href = url; a.download = "Revision_UPM.xlsx"; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  } catch { message("No se pudo exportar la revisión."); }
};
