# Revisor UPM · FAS

Aplicación web para revisar planillas XLSX de UPM Paso de los Toros contra PostgreSQL mediante Cloudflare Hyperdrive.

## Dos controles

- **Sin MCS:** compara fecha, producto, origen, bruto, tara, neto y matrícula.
- **Con MCS:** agrega la comparación de MCS y, si está presente, densidad. Genera un acumulado por fecha, origen y producto de UPM y FAS. El modo se detecta por las columnas de la planilla.

El número de UPM se cruza con `remitos2.rtoorigen`. Se consultan las entradas del depósito UPM - Paso de los Toros. El número interno de FAS es `remito`. El Excel se lee en el navegador. Solo se envían los números al Worker.

## Archivos

- `public/index.html`, `public/style.css`, `public/app.js`, `public/core.js` contienen la interfaz y la comparación.
- `src/worker.js` consulta PostgreSQL con parámetros y exige una identidad autenticada por Cloudflare Access del dominio fas.com.uy.
- `wrangler.jsonc` configura el Worker y Hyperdrive.
- `scripts/vendor.mjs` copia ExcelJS a los archivos públicos durante el build.
- `test/core.test.js` prueba la comparación con datos de ejemplo.

## Publicar desde GitHub

1. Subí el contenido de esta carpeta a la raíz de un repositorio de GitHub.
2. En Cloudflare Workers Builds conectá el repositorio. Usá `npm run build` como comando de compilación y `npx wrangler deploy` como comando de despliegue.
3. `wrangler.jsonc` contiene el ID de Hyperdrive proporcionado. Confirmá que corresponde a LOGISTICA.
4. En Workers & Pages → revisor-upm → Access, activá Protect this Worker behind Access para All traffic. Configurá una política Allow con Include → Emails ending in / Email domain y el dominio `fas.com.uy`. No agregues reglas Bypass ni Include Everyone.
5. Configurá el método de identidad en Cloudflare Access. Podés usar One-time PIN por correo si está habilitado en tu cuenta. Verificá acceso con un correo corporativo y rechazo con uno externo.

La interfaz se sirve desde el Worker. Se requiere esta modalidad porque Static Assets no transmite ctx.access al código del Worker. No se requiere API_TOKEN. El Worker comprueba la identidad proporcionada por Access y exige el dominio exacto. Si Access no está configurado, devuelve 403. El código no crea la política de Cloudflare automáticamente.

## Prueba local

Con Node.js 22 o posterior ejecutá `npm install`, `npm test` y `npm run build`. La autenticación requiere Access en el Worker desplegado o una simulación local de ctx.access según la documentación de Cloudflare. Sin identidad el Worker devuelve 403.

## Reglas y límites

- Se reconocen los encabezados de la planilla recibida y variantes comunes en las primeras 20 filas. El límite es 20 MB y 20.000 filas.
- La fecha se compara por día. Los pesos se consideran toneladas en ambos lados. La tolerancia inicial es 0,01 para pesos y MCS y 0,001 para densidad.
- Las equivalencias de origen y producto se editan desde Configuración. Se incluyeron las equivalencias observadas para Santa Teresa 2025 y Dunnii 7.20 Certificado. Agregá las demás según los nombres reales de FAS.
- Los números duplicados se marcan para revisión. El acumulado excluye números duplicados o inválidos. Los MCS FAS incluyen solo coincidencias únicas con valor disponible. La diferencia acumulada usa únicamente pares con ambos valores.
- El selector de densidad permite elegir `densidad` o `densidad_promedio` de FAS.
- El MCS del sistema se lee de `metros_cubicos` en la entrada. Si FAS guarda el volumen únicamente en una alta por ajuste, se necesita confirmar la relación entre ambos registros para incorporarla. Los valores ausentes se muestran sin dato.
- La consulta es de solo lectura. Se recomienda un usuario de PostgreSQL con permiso SELECT únicamente sobre los datos necesarios. Para uso compartido, se puede sumar Cloudflare Access y políticas por usuario.

## Verificación inicial

Probá primero con la planilla de 413 filas recibida. Los números 322061, 322076 y 322079 coinciden con los ejemplos consultados. Revisá las equivalencias de producto y origen antes de validar el resto. Para el segundo formato, verificá los encabezados, unidades y la disponibilidad de MCS en FAS.
