import { Client } from "pg";
import { authorized } from "./access.js";
import { assets } from "./generated-assets.js";

const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }
});

export default {
  async fetch(request, env, ctx) {
    if (!await authorized(ctx)) return json({ error: "Acceso reservado a cuentas @fas.com.uy mediante Cloudflare Access" }, 403);
    const url = new URL(request.url);
    if (url.pathname !== "/api/remitos") {
      const asset = Object.hasOwn(assets, url.pathname) ? assets[url.pathname] : null;
      if (!asset) return new Response("Página no encontrada", { status: 404 });
      if (request.method !== "GET" && request.method !== "HEAD") return new Response("Método no permitido", { status: 405 });
      return new Response(request.method === "HEAD" ? null : asset.body, {
        headers: {
          "Content-Type": asset.type,
          "Cache-Control": "private, no-store",
          "X-Content-Type-Options": "nosniff"
        }
      });
    }
    if (request.method !== "POST") return json({ error: "Método no permitido" }, 405);
    if (!env.HYPERDRIVE) return json({ error: "Configuración del servidor incompleta" }, 503);
    if (Number(request.headers.get("Content-Length") || 0) > 60000)
      return json({ error: "Solicitud demasiado grande" }, 413);
    let body;
    try {
      const raw = await request.text();
      if (raw.length > 60000) return json({ error: "Solicitud demasiado grande" }, 413);
      body = JSON.parse(raw);
    } catch { return json({ error: "JSON inválido" }, 400); }
    if (!Array.isArray(body?.numeros) || body.numeros.length < 1 || body.numeros.length > 500 ||
        body.numeros.some(n => typeof n !== "string" || !/^\d{1,20}$/.test(n)))
      return json({ error: "Enviar entre 1 y 500 números de remito válidos" }, 400);
    const client = new Client({ connectionString: env.HYPERDRIVE.connectionString });
    try {
      await client.connect();
      const result = await client.query(`
        SELECT fecharto::text AS fecha, remito::text AS remito,
               rtoorigen::text AS numero, origen::text AS origen,
               nombreprod2::text AS producto, brutoton::text AS bruto,
               taraton::text AS tara, neto::text AS neto,
               matricula::text AS matricula, metros_cubicos::text AS mcs,
               densidad::text AS densidad, densidad_promedio::text AS densidad_promedio
        FROM public.vw_revisor_upm_entradas
        WHERE UPPER(TRIM(deposito)) = 'UPM - PASO DE LOS TOROS'
          AND LOWER(TRIM(tipo_remito)) = 'entrada'
          AND TRIM(rtoorigen::text) = ANY($1::text[])
      `, [[...new Set(body.numeros)]]);
      return json({ registros: result.rows });
    } catch (error) {
      console.error("Consulta UPM falló", error.message);
      return json({ error: "No se pudo consultar PostgreSQL. Revisar Hyperdrive y los campos de remitos2." }, 502);
    } finally {
      try { await client.end(); } catch {}
    }
  }
};
