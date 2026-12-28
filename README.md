# Revisor UPM · FAS

Aplicación web para revisar planillas XLSX de UPM Paso de los Toros contra PostgreSQL mediante Cloudflare Hyperdrive.

## Dos controles

- **Sin MCS:** compara fecha, producto, origen, bruto, tara, neto y matrícula.
- **Con MCS:** agrega la comparación de MCS y, si está presente, densidad. Genera un acumulado por fecha, origen y producto de UPM y FAS. El modo se detecta por las columnas de la planilla.

El número de UPM se cruza con `remitos2.rtoorigen`. Se consultan las entradas del depósito UPM - Paso de los Toros. El número interno de FAS es `remito`. El Excel se lee en el navegador. Solo se envían los números al Worker.

## Archivos

- `public/index.html`, `public/style.css`, `public/app.js`, `public/core.js` contienen la interfaz y la comparación.
- `src/worker.js` consulta PostgreSQL con parámetros y exige una clave de acceso.
- `wrangler.jsonc` configura el Worker y Hyperdrive.
- `scripts/vendor.mjs` copia ExcelJS a los archivos públicos durante el build.
- `test/core.test.js` prueba la comparación con datos de ejemplo.

## Publicar desde GitHub

1. Subí el contenido de esta carpeta a un repositorio de GitHub. El archivo `wrangler.jsonc` debe quedar en la raíz del proyecto.
2. En Cloudflare, conectá el repositorio en Workers Builds. Usá `npm run build` como comando de compilación y `npx wrangler deploy` como comando de despliegue. Si el proyecto está en una subcarpeta, indicá esa carpeta como raíz.
3. En `wrangler.jsonc`, reemplazá `REEMPLAZAR_CON_ID_DE_HYPERDRIVE` por el ID de tu configuración Hyperdrive conectada a LOGISTICA. El ID identifica la conexión. Las credenciales de PostgreSQL se configuran en Hyperdrive y permanecen fuera del repositorio.
4. En el Worker, agregá un secreto de runtime llamado `API_TOKEN` en Settings → Variables and Secrets. Usá una clave larga y aleatoria. También podés hacerlo con `npx wrangler secret put API_TOKEN` desde la carpeta del proyecto. No lo guardes en GitHub.
5. Abrí la URL del Worker. Ingresá la clave, seleccioná el XLSX y presioná Revisar planilla. La clave se mantiene en el formulario durante la sesión de la página.

Si Cloudflare requiere que el Worker exista antes de agregar el secreto, realizá primero el despliegue y luego configurá el secreto. La API queda deshabilitada hasta que exista.

## Prueba local

Con Node.js 22 o posterior, ejecutá

```sh
npm install
npm test
npm run build
```

Para probar contra Hyperdrive, configurá el ID en `wrangler.jsonc`, creá un archivo local `.dev.vars` con `API_TOKEN=tu_clave` y ejecutá `npm run dev`. No subas `.dev.vars` al repositorio.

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
