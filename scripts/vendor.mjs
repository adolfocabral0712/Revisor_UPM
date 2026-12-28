import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";

await mkdir("public/vendor", { recursive: true });
await copyFile("node_modules/exceljs/dist/exceljs.min.js", "public/vendor/exceljs.min.js");

const files = [
  ["/", "public/index.html", "text/html; charset=utf-8"],
  ["/index.html", "public/index.html", "text/html; charset=utf-8"],
  ["/app.js", "public/app.js", "text/javascript; charset=utf-8"],
  ["/core.js", "public/core.js", "text/javascript; charset=utf-8"],
  ["/density.js", "public/density.js", "text/javascript; charset=utf-8"],
  ["/style.css", "public/style.css", "text/css; charset=utf-8"],
  ["/vendor/exceljs.min.js", "public/vendor/exceljs.min.js", "text/javascript; charset=utf-8"]
];
const assets = {};
for (const [route, file, type] of files) assets[route] = { type, body: await readFile(file, "utf8") };
await writeFile("src/generated-assets.js", "export const assets = " + JSON.stringify(assets) + ";\n");
