import { renderDensity, densityGroups } from "./density.js";
import { norm, number, day, id, defaultAliases, canonical, fields, compare, volumes } from "./core.js";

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
    const tol = number($("tol").value);
    if (tol === null || tol < 0) throw Error("Revisá la tolerancia de pesos.");
    const aliases = JSON.parse($("aliases").value);
    for (const k of ["origen","producto"]) {
      if (aliases[k] && (typeof aliases[k] !== "object" || Array.isArray(aliases[k]) ||
          Object.values(aliases[k]).some(v => typeof v !== "string"))) throw Error("Equivalencias inválidas.");
    }
    const { rows, cols } = readRows();
    if (!rows.length) throw Error("La hoja no contiene registros.");
    hasVolume = !!cols.mcs;
    options = { tolerance: tol, aliases, optional: [] };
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
        system.get(key).push(s);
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
function groupedSummary() {
  const groups = new Map();
  let excluded = 0;
  for (const r of results) {
    if (!/^\d{1,20}$/.test(r.row.numero) || r.status === "DUPLICADO EXCEL") { excluded++; continue; }
    const origin = canonical(r.row.origen, options?.aliases?.origen) || "SIN ORIGEN";
    const product = canonical(r.row.producto, options?.aliases?.producto) || "SIN PRODUCTO";
    const key = JSON.stringify([origin,product]);
    if (!groups.has(key)) groups.set(key,{origen:origin,producto:product,viajes:0,
      tons:0,tonsCount:0,mcs:0,mcsCount:0,density:0,densityCount:0});
    const g = groups.get(key); g.viajes++;
    const tons = number(r.row.neto), mcs = number(r.row.mcs), density = number(r.row.densidad);
    if (tons !== null) { g.tons += tons; g.tonsCount++; }
    if (mcs !== null && mcs > 0) { g.mcs += mcs; g.mcsCount++; }
    if (density !== null && density > 0) { g.density += density; g.densityCount++; }
  }
  const list = [...groups.values()].sort((a,b) => a.origen.localeCompare(b.origen,"es") || a.producto.localeCompare(b.producto,"es"));
  for (const g of list) {
    if (g.tonsCount === g.viajes && g.mcsCount === g.viajes && g.mcs > 0) {
      g.densidad = g.tons / g.mcs; g.criterio = "TONS / MCS";
    } else if (g.densityCount === g.viajes) {
      g.densidad = g.density / g.densityCount; g.criterio = "Promedio simple planilla";
    } else { g.densidad = null; g.criterio = "Sin datos completos"; }
  }
  return {list,excluded};
}
function renderSummary() {
  const {list,excluded} = groupedSummary();
  $("summaryInfo").textContent = "Datos de la planilla, incluidos los remitos no encontrados en FAS. " +
    "La densidad se calcula con TONS/MCS cuando el grupo tiene datos completos. En otro caso se usa el promedio de densidad informado si está completo. " +
    "Se excluyen números inválidos o duplicados en la planilla (" + excluded + " filas).";
  $("summaryRows").replaceChildren();
  for (const g of list) {
    const tr = el("tr");
    const tons = g.tonsCount ? fmt(g.tons) + (g.tonsCount < g.viajes ? " (parcial)" : "") : "—";
    const mcs = g.mcsCount ? fmt(g.mcs) + (g.mcsCount < g.viajes ? " (parcial)" : "") : "—";
    const density = g.densidad === null ? "—" : g.densidad.toLocaleString("es-UY",{minimumFractionDigits:3,maximumFractionDigits:6});
    for (const v of [g.origen,g.producto,g.viajes,tons,density,mcs,g.criterio]) tr.append(el("td",v));
    $("summaryRows").append(tr);
  }
}
function selectStatus(status) {
  $("filter").value = status; $("search").value = ""; page = 0;
  $("allResults").open = true;
  draw(); $("allResults").scrollIntoView({behavior:"smooth",block:"start"});
}
function updateStatusCards() {
  for (const card of $("cards").querySelectorAll("button")) {
    const active = card.dataset.status === $("filter").value;
    card.classList.toggle("selected",active); card.setAttribute("aria-pressed",String(active));
  }
}
function render() {
  $("mode").textContent = hasVolume ? "Control de ingresos · MCS disponible para el acumulado informativo." :
    "Control de ingresos.";
  $("cards").replaceChildren(); $("filter").replaceChildren();
  const statuses = ["CORRECTO","REVISAR","NO ENCONTRADO","DUPLICADO SISTEMA","DUPLICADO EXCEL","NUMERO INVALIDO"];
  const all = el("option","Todos los estados"); all.value = ""; $("filter").append(all);
  for (const status of ["TOTAL", ...statuses]) {
    const count = status === "TOTAL" ? results.length : results.filter(r => r.status === status).length;
    if (status !== "TOTAL" && status !== "NO ENCONTRADO" && !count) continue;
    const card = el("button",null,"card status-card " + (status === "TOTAL" ? "" : tone(status)));
    card.type = "button"; card.dataset.status = status === "TOTAL" ? "" : status;
    card.onclick = () => selectStatus(card.dataset.status);
    card.append(el("strong", count), el("span", status)); $("cards").append(card);
    if (status !== "TOTAL") { const o = el("option",status); o.value = status; $("filter").append(o); }
  }
  $("volume").hidden = !hasVolume;
  if (hasVolume) {
    const v = volumes(results);
    $("volumeInfo").textContent = "MCS de la planilla: " + (v.upmCount ? fmt(v.upm) : "sin datos") +
      ". Información para el acumulado. Se excluyen números duplicados o inválidos.";
    $("volumeRows").replaceChildren();
    for (const g of v.groups) {
      const tr = el("tr");
      for (const x of [g.fecha,g.origen,g.producto,g.viajes,g.upmCount ? fmt(g.upm) : "—"]) tr.append(el("td",x));
      $("volumeRows").append(tr);
    }
  }
  renderFieldTables(); renderSummary(); renderDensity(results,options.aliases);
  $("search").value = ""; draw();
}
function filtered() {
  const s = $("filter").value, q = norm($("search").value);
  return results.filter(r => (!s || r.status === s) &&
    (!q || norm([r.row.numero,r.row.origen,r.row.producto,r.sys?.remito].join(" ")).includes(q)));
}
function controlFields() {
  return [["origen","Origen"],["producto","Producto"],["fecha","Fecha"],
    ["matricula","Matrícula"],["neto","TONS"]];
}
function checkStatus(r, key) {
  if (r.status.startsWith("DUPLICADO") || r.status === "NUMERO INVALIDO") return "—";
  const c = r.checks.find(c => c.key === key);
  return !c ? "—" : c.status === "DIFERENCIA" ? "REVISAR" : c.status;
}
function reviewFields(r) {
  if (!r.checks.length || r.status.startsWith("DUPLICADO")) return r.status;
  const labels = { origen:"ORIGEN", producto:"PRODUCTO", fecha:"FECHA",
    matricula:"MATRÍCULA", neto:"TONS", bruto:"BRUTO", tara:"TARA" };
  return r.checks.filter(c => c.status !== "OK").map(c => labels[c.key] || c.label).join(", ") || "—";
}
function fieldDifferences(key) {
  return results.filter(r => r.status === "REVISAR").flatMap(r => {
    const check = r.checks.find(c => c.key === key && c.status !== "OK");
    return check ? [{ r, check }] : [];
  });
}
function fieldValue(v, key) {
  if (v === null || v === undefined || v === "") return "Sin dato";
  if (key === "fecha") return day(v) || display(v);
  if (key === "neto" && number(v) !== null)
    return number(v).toLocaleString("es-UY", { maximumFractionDigits: 3 });
  return display(v);
}
function renderFieldTables() {
  $("fieldCards").replaceChildren();
  $("fieldTables").replaceChildren();
  for (const [key, label] of controlFields()) {
    const differences = fieldDifferences(key);
    const compared = results.some(r => (r.status === "CORRECTO" || r.status === "REVISAR") && r.checks.some(c => c.key === key));
    const link = el("a", null, "card field-card " + (differences.length ? "bad" : compared ? "ok" : "warn"));
    link.href = "#field-" + key;
    link.append(el("span",label), el("strong",differences.length),
      el("span",differences.length === 1 ? "Hay 1 diferencia" : differences.length ? "Hay " + differences.length + " diferencias" : compared ? "Sin diferencias" : "Sin comparar"));
    $("fieldCards").append(link);
    const section = el("details",null,"field-panel"); section.id = "field-" + key;
    section.open = false;
    const countText = differences.length === 1 ? "Hay 1 diferencia" : "Hay " + differences.length + " diferencias";
    const title = differences.length ? label + " · " + countText :
      label + " · " + (compared ? "Sin diferencias" : "Sin comparar");
    section.append(el("summary",title,"field-summary " + (differences.length ? "bad" : compared ? "ok" : "warn")));
    link.onclick = () => { section.open = true; };
    if (!differences.length) {
      section.append(el("p",compared ? "Sin diferencias en las comparaciones disponibles." : "No hay registros comparables para este campo.","badge " + (compared ? "ok" : "warn")));
      $("fieldTables").append(section); continue;
    }
    const wrap = el("div",null,"tablewrap"), table = el("table");
    const head = el("thead"), hr = el("tr");
    for (const title of ["Número UPM","Remito FAS","UPM","FAS","Resultado"]) hr.append(el("th",title));
    head.append(hr); table.append(head);
    const body = el("tbody"); table.append(body); wrap.append(table); section.append(wrap);
    const more = el("button","Mostrar más");
    let shown = 0;
    function nextBatch() {
      for (const {r,check} of differences.slice(shown,shown+100)) {
        const row = el("tr");
        for (const v of [r.row.numero,r.sys?.remito || "—",fieldValue(check.excel,key),
          fieldValue(check.sistema,key),check.status === "SIN DATO" ? "SIN DATO" : "REVISAR"]) row.append(el("td",v));
        body.append(row);
      }
      shown = Math.min(shown+100,differences.length);
      more.hidden = shown >= differences.length;
    }
    more.onclick = nextBatch; section.append(more); nextBatch();
    const back = el("a","Volver a las tarjetas","back-link"); back.href = "#fieldCards"; section.append(back);
    $("fieldTables").append(section);
  }
}
function differenceDetail(r) {
  if (r.status.startsWith("DUPLICADO") || r.status === "NUMERO INVALIDO" || r.status === "NO ENCONTRADO")
    return r.status;
  return r.checks.filter(c => c.status !== "OK").map(c => {
    const label = c.key === "neto" ? "TONS" : c.label;
    if (c.status === "SIN DATO") return label + " (sin dato · UPM: " + display(c.excel) + " / FAS: " + display(c.sistema) + ")";
    return label + " (UPM: " + display(c.excel) + " / FAS: " + display(c.sistema) + ")";
  }).join(", ") || "—";
}
function remittanceDetail(r) {
  if (r.status.startsWith("DUPLICADO") || r.status === "NUMERO INVALIDO" || r.status === "NO ENCONTRADO")
    return el("span",r.status,"badge warn");
  const issues = r.checks.filter(c => c.status !== "OK");
  if (!issues.length) return el("span","—");
  if (issues.length === 1) return el("span",differenceDetail(r),"bad");
  const labels = {fecha:"FECHA",producto:"PRODUCTO",origen:"ORIGEN",matricula:"MATRÍCULA",neto:"TONS",bruto:"BRUTO",tara:"TARA"};
  const details = el("details");
  const summary = el("summary",issues.map(c => labels[c.key] || c.label).join(", "),"badge bad");
  details.append(summary,el("p",differenceDetail(r)));
  return details;
}
function draw() {
  const list = filtered();
  updateStatusCards();
  page = Math.min(page, Math.max(0, Math.ceil(list.length / size) - 1));
  const columns = controlFields();
  const head = el("tr");
  for (const h of ["Número UPM","Remito FAS","Origen", ...columns.filter(([key]) => key !== "origen").map(c => c[1]),"Estado","Detalle"]) head.append(el("th",h));
  $("resultHead").replaceChildren(head);
  $("rows").replaceChildren();
  for (const r of list.slice(page * size, (page + 1) * size)) {
    const tr = el("tr",null,r.status === "NO ENCONTRADO" ? "missing-row" : "");
    for (const x of [r.row.numero,r.sys?.remito || "—"]) tr.append(el("td",x));
    const origin = el("td");
    const originStatus = checkStatus(r,"origen");
    origin.append(el("span",display(r.row.origen),originStatus === "REVISAR" || originStatus === "SIN DATO" ? "badge bad" : ""));
    tr.append(origin);
    for (const [key] of columns.filter(([key]) => key !== "origen")) {
      const status = checkStatus(r,key), td = el("td");
      td.append(el("span",status,"badge " + tone(status)));
      tr.append(td);
    }
    const st = el("td"); st.append(el("span",r.status,"badge " + tone(r.status))); tr.append(st);
    const td = el("td",null,"detail");
    td.append(remittanceDetail(r)); tr.append(td); $("rows").append(tr);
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
    control.addRow(["Fila","Número UPM","Remito FAS","Revisar", ...columns.map(c => c[1]),"Estado","Detalle"]);
    for (const r of results) control.addRow([r.row.fila,r.row.numero,r.sys?.remito || "",
      reviewFields(r), ...columns.map(([key]) => checkStatus(r,key)),r.status,differenceDetail(r)]);
    control.columns.forEach(c => c.width = 22);
    control.getRow(1).font = { bold:true, color:{argb:"FFFFFFFF"} };
    control.getRow(1).fill = { type:"pattern",pattern:"solid",fgColor:{argb:"FFC65312"} };
    control.views = [{ state:"frozen", ySplit:1 }];
    control.autoFilter = { from:{row:1,column:1}, to:{row:1,column:control.columnCount} };
    const sheet = out.addWorksheet("Detalle");
    sheet.addRow(["Fila","Número UPM","Remito FAS","Revisar","Detalle"]);
    for (const r of results) if (r.status !== "CORRECTO")
      sheet.addRow([r.row.fila,r.row.numero,r.sys?.remito || "",reviewFields(r),differenceDetail(r)]);
    sheet.columns.forEach(c => c.width = 24);
    sheet.getColumn(5).width = 90;
    sheet.getRow(1).font = { bold:true, color:{argb:"FFFFFFFF"} };
    sheet.getRow(1).fill = { type:"pattern",pattern:"solid",fgColor:{argb:"FFC65312"} };
    sheet.views = [{ state:"frozen", ySplit:1 }];
    for (const [key,label] of controlFields()) {
      const tab = out.addWorksheet(label);
      tab.addRow(["Número UPM","Remito FAS","UPM","FAS","Resultado"]);
      for (const {r,check} of fieldDifferences(key))
        tab.addRow([r.row.numero,r.sys?.remito || "",fieldValue(check.excel,key),
          fieldValue(check.sistema,key),check.status === "SIN DATO" ? "SIN DATO" : "REVISAR"]);
      tab.columns.forEach(c => c.width = 30);
      tab.getRow(1).font = {bold:true,color:{argb:"FFFFFFFF"}};
      tab.getRow(1).fill = {type:"pattern",pattern:"solid",fgColor:{argb:"FFC65312"}};
      tab.views = [{state:"frozen",ySplit:1}];
    }
    const summary = out.addWorksheet("Resumen origen producto");
    summary.addRow(["Origen","Producto","Viajes","TONS","Densidad","MCS","Cálculo densidad","Filas con TONS","Filas con MCS"]);
    for (const g of groupedSummary().list) summary.addRow([g.origen,g.producto,g.viajes,
      g.tonsCount ? g.tons : null,g.densidad,g.mcsCount ? g.mcs : null,g.criterio,g.tonsCount,g.mcsCount]);
    summary.columns.forEach(c => c.width = 23);
    summary.getColumn(5).numFmt = "0.000000";
    summary.getRow(1).font = {bold:true,color:{argb:"FFFFFFFF"}};
    summary.getRow(1).fill = {type:"pattern",pattern:"solid",fgColor:{argb:"FFC65312"}};
    summary.views = [{state:"frozen",ySplit:1}];
    const densityGroupsList = densityGroups(results,options.aliases);
    if (densityGroupsList.length) {
      const stats = out.addWorksheet("Estadísticas densidad");
      stats.addRow(["Origen","Producto","N","Media t/m³","Mediana","Desv. estándar muestral","CV %","Mínimo","Máximo","Rango","Q1","Q3","Outliers"]);
      for (const g of densityGroupsList) stats.addRow([g.origen,g.producto,g.n,g.mean,g.median,g.sd,g.cv,
        g.min,g.max,g.range,g.q1,g.q3,g.n >= 4 ? g.outliers.length : null]);
      stats.columns.forEach(c => c.width=23); stats.getRow(1).font={bold:true};
      stats.views=[{state:"frozen",ySplit:1}];
      const outliers=out.addWorksheet("Outliers densidad");
      outliers.addRow(["Origen","Producto","Número UPM","Fecha","Densidad t/m³"]);
      for (const g of densityGroupsList) for (const pt of g.outliers)
        outliers.addRow([g.origen,g.producto,pt.numero,pt.fecha,pt.value]);
      outliers.columns.forEach(c => c.width=25); outliers.getRow(1).font={bold:true};
      outliers.views=[{state:"frozen",ySplit:1}];
    }
    if (hasVolume) {
      const vs = out.addWorksheet("Acumulado MCS");
      vs.addRow(["Fecha","Origen","Producto","Viajes","MCS planilla"]);
      for (const g of volumes(results).groups) vs.addRow([g.fecha,g.origen,g.producto,g.viajes,
        g.upmCount ? g.upm : null]);
      vs.columns.forEach(c => c.width = 24); vs.getRow(1).font = { bold:true };
    }
    const blob = new Blob([await out.xlsx.writeBuffer()], {type:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"});
    const url = URL.createObjectURL(blob), a = document.createElement("a");
    a.href = url; a.download = "Revision_UPM.xlsx"; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  } catch { message("No se pudo exportar la revisión."); }
};
