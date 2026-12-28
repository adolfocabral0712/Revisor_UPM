import { canonical, number, day } from "./core.js";

export function quantile(sorted, p) {
  if (!sorted.length) return null;
  const i = (sorted.length - 1) * p, lo = Math.floor(i), hi = Math.ceil(i);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (i - lo);
}

export function densityGroups(results, aliases = {}) {
  const map = new Map();
  for (const r of results) {
    if (!/^\d{1,20}$/.test(r.row.numero) || r.status === "DUPLICADO EXCEL") continue;
    const value = number(r.row.densidad);
    if (value === null || value <= 0) continue;
    const origen = canonical(r.row.origen, aliases.origen) || "SIN ORIGEN";
    const producto = canonical(r.row.producto, aliases.producto) || "SIN PRODUCTO";
    const key = JSON.stringify([origen,producto]);
    if (!map.has(key)) map.set(key,{origen,producto,points:[]});
    map.get(key).points.push({value,numero:r.row.numero,fecha:day(r.row.fecha)});
  }
  const groups = [...map.values()];
  for (const g of groups) {
    g.points.sort((a,b) => a.value - b.value);
    const v = g.points.map(p => p.value), n = v.length;
    const mean = v.reduce((a,b) => a+b,0)/n;
    const sd = n > 1 ? Math.sqrt(v.reduce((a,b) => a+(b-mean)**2,0)/(n-1)) : null;
    const q1 = quantile(v,.25), median = quantile(v,.5), q3 = quantile(v,.75), iqr = q3-q1;
    const lo = q1-1.5*iqr, hi = q3+1.5*iqr;
    for (const p of g.points) p.outlier = n >= 4 && (p.value < lo || p.value > hi);
    const inside = g.points.filter(p => !p.outlier).map(p => p.value);
    Object.assign(g,{n,mean,sd,median,q1,q3,iqr,min:v[0],max:v[n-1],
      range:v[n-1]-v[0],cv:sd === null ? null : sd/mean*100,
      whiskerLow:inside[0] ?? v[0],whiskerHigh:inside.at(-1) ?? v[n-1],
      outliers:g.points.filter(p => p.outlier)});
  }
  return groups.sort((a,b) => a.origen.localeCompare(b.origen,"es") || a.producto.localeCompare(b.producto,"es"));
}

const fmt = (n,d=4) => n == null ? "—" : n.toLocaleString("es-UY",{minimumFractionDigits:d,maximumFractionDigits:d});
const ns = "http://www.w3.org/2000/svg";
function svg(tag,attrs={},text) {
  const e = document.createElementNS(ns,tag);
  for (const [k,v] of Object.entries(attrs)) e.setAttribute(k,String(v));
  if (text != null) e.textContent = text;
  return e;
}
function title(e,text) { e.append(svg("title",{},text)); }
function html(tag,text) {
  const e = document.createElement(tag);
  if (text != null) e.textContent = text;
  return e;
}
function shorten(s,n=33) { return s.length > n ? s.slice(0,n-1)+"…" : s; }

function drawChart(container,groups) {
  container.replaceChildren();
  if (!groups.length) return;
  const width=980, left=260, right=42, top=42, rowH=64, height=top+groups.length*rowH+14;
  let min=Infinity,max=-Infinity;
  for (const g of groups) {
    min=Math.min(min,g.min,g.sd === null ? g.min : g.mean-g.sd);
    max=Math.max(max,g.max,g.sd === null ? g.max : g.mean+g.sd);
  }
  const pad = (max-min)*.06 || .01; min-=pad; max+=pad;
  const x = v => left+(v-min)/(max-min)*(width-left-right);
  const root=svg("svg",{viewBox:"0 0 "+width+" "+height,role:"img","aria-label":"Distribución de densidades en toneladas por metro cúbico"});
  for(let i=0;i<=6;i++) {
    const v=min+(max-min)*i/6, px=x(v);
    root.append(svg("line",{x1:px,x2:px,y1:29,y2:height-8,stroke:"#dedbd7","stroke-dasharray":"3 4"}));
    root.append(svg("text",{x:px,y:20,"text-anchor":"middle",fill:"#444","font-size":13},fmt(v)));
  }
  root.append(svg("text",{x:8,y:20,fill:"#444","font-size":13},"Origen / producto"));
  groups.forEach((g,i) => {
    const y=top+i*rowH+rowH/2;
    const name=svg("g");
    title(name,g.origen+" · "+g.producto+" · n="+g.n);
    name.append(svg("text",{x:8,y:y-4,fill:"#222","font-size":14,"font-weight":650},shorten(g.origen)),
      svg("text",{x:8,y:y+15,fill:"#555","font-size":13},shorten(g.producto)+" · n="+g.n));
    root.append(name);
    if(g.sd !== null) {
      const band=svg("rect",{x:x(g.mean-g.sd),y:y-19,width:Math.max(1,x(g.mean+g.sd)-x(g.mean-g.sd)),height:38,fill:"#dceaf9",rx:3});
      title(band,"Media ± 1 desviación estándar: "+fmt(g.mean-g.sd)+" a "+fmt(g.mean+g.sd)); root.append(band);
    }
    root.append(svg("line",{x1:x(g.whiskerLow),x2:x(g.whiskerHigh),y1:y,y2:y,stroke:"#a8440b","stroke-width":2}));
    for(const v of [g.whiskerLow,g.whiskerHigh])
      root.append(svg("line",{x1:x(v),x2:x(v),y1:y-8,y2:y+8,stroke:"#a8440b","stroke-width":2}));
    const box=svg("rect",{x:x(g.q1),y:y-12,width:Math.max(1,x(g.q3)-x(g.q1)),height:24,fill:"#ffb86b","fill-opacity":.65,stroke:"#a8440b","stroke-width":1.5});
    title(box,"Q1: "+fmt(g.q1)+" · Mediana: "+fmt(g.median)+" · Q3: "+fmt(g.q3)); root.append(box);
    root.append(svg("line",{x1:x(g.median),x2:x(g.median),y1:y-12,y2:y+12,stroke:"#632b08","stroke-width":2.5}));
    // Se muestran todos los outliers y hasta 150 puntos ordinarios por grupo.
    const normal=g.points.filter(p=>!p.outlier), step=Math.max(1,Math.ceil(normal.length/150));
    const shown=[...normal.filter((_,j)=>j%step===0),...g.outliers];
    shown.forEach((p,j) => {
      const jitter=((j*37)%19)-9;
      const dot=svg("circle",{cx:x(p.value),cy:y+jitter,r:p.outlier?4.5:2.6,
        fill:p.outlier?"#c62828":"#8b4d20","fill-opacity":p.outlier?1:.58,stroke:p.outlier?"white":"none","stroke-width":1});
      title(dot,"Remito "+p.numero+" · "+(p.fecha||"Sin fecha")+" · "+fmt(p.value)+(p.outlier?" · Atípico":""));
      root.append(dot);
    });
    const mx=x(g.mean);
    const mean=svg("polygon",{points:(mx)+","+(y-7)+" "+(mx+7)+","+y+" "+mx+","+(y+7)+" "+(mx-7)+","+y,fill:"#1762a1",stroke:"white","stroke-width":1.2});
    title(mean,"Media: "+fmt(g.mean)); root.append(mean);
  });
  container.append(root);
}

export function renderDensity(results, aliases) {
  const get=id=>document.getElementById(id);
  const groups=densityGroups(results,aliases);
  get("densityPanel").hidden=false;
  const select=get("densitySelect"), prev=get("densityPrev"), next=get("densityNext");
  select.replaceChildren();
  const all=html("option","Todos los orígenes y productos"); all.value="all"; select.append(all);
  groups.forEach((g,i) => {
    const opt=html("option",g.origen+" · "+g.producto+" (n="+g.n+")"); opt.value=String(i); select.append(opt);
  });
  get("densityInfo").textContent=groups.length
    ? "Distribución de densidad de la planilla, en t/m³. Los remitos sin coincidencia FAS se incluyen si tienen densidad válida."
    : "La planilla no contiene densidades positivas válidas para graficar.";
  let page=0;
  function update() {
    const filtered=select.value==="all"?groups:[groups[Number(select.value)]].filter(Boolean);
    const pages=Math.ceil(filtered.length/12);
    page=Math.min(page,Math.max(0,pages-1));
    const visible=filtered.slice(page*12,(page+1)*12);
    drawChart(get("densityChart"),visible);
    get("densityPage").textContent=pages?(page+1)+" / "+pages:"0 / 0";
    prev.disabled=page===0; next.disabled=page+1>=pages;
    const body=get("densityRows"); body.replaceChildren();
    for(const g of visible) {
      const tr=html("tr");
      for(const v of [g.origen,g.producto,g.n,fmt(g.mean),fmt(g.median),fmt(g.sd),
        g.cv===null?"—":fmt(g.cv,2)+"%",fmt(g.range),g.n<4?"No evaluable":g.outliers.length])
        tr.append(html("td",String(v)));
      body.append(tr);
    }
  }
  select.onchange=()=>{page=0;update();};
  prev.onclick=()=>{page=Math.max(0,page-1);update();};
  next.onclick=()=>{page++;update();};
  update();
}
