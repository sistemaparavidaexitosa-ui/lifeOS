import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  boardACsv,
  boardAHojas,
  bloqueVacio,
  celdaExcel,
  datosDeGrafica,
  nombreDeArchivo,
  numero,
  sanearBloques,
  tablasDelBoard,
  type Bloque
} from "../../src/lib/domain/execution/board-bloques.ts";
import { crc32, crearXlsx, letraColumna, nombresDeHoja } from "../../src/lib/domain/export/xlsx.ts";

let n = 0;
const id = () => `id${++n}`;

test("sanearBloques: acepta lo válido, descarta lo raro y rehace ids repetidos", () => {
  const b = sanearBloques(
    [
      { id: "a", tipo: "titulo", texto: "Plan" },
      { id: "a", tipo: "texto", texto: "otro con el mismo id" },
      { tipo: "nada" },
      null,
      "texto suelto",
      { tipo: "separador" }
    ],
    id
  );
  assert.deepEqual(b.map((x) => x.tipo), ["titulo", "texto", "separador"]);
  assert.equal(b[0].id, "a");
  assert.notEqual(b[1].id, "a");
  assert.equal(new Set(b.map((x) => x.id)).size, 3);
});

test("sanearBloques: entiende la forma floja que puede mandar la IA", () => {
  const [lista, tareas, tabla] = sanearBloques(
    [
      { type: "bullets", items: ["uno", 2] },
      { tipo: "checklist", items: ["comprar", { texto: "pagar", hecho: true }] },
      { tipo: "table", columns: ["A", "B"], rows: [["1"], ["2", "3", "4"]] }
    ],
    id
  );
  assert.deepEqual(lista, { id: lista.id, tipo: "lista", items: ["uno", "2"] });
  assert.equal(tareas.tipo, "tareas");
  if (tareas.tipo === "tareas") assert.deepEqual(tareas.items, [{ texto: "comprar", hecho: false }, { texto: "pagar", hecho: true }]);
  assert.equal(tabla.tipo, "tabla");
  if (tabla.tipo === "tabla") {
    // Rectangular: tantas columnas como la fila más ancha.
    assert.deepEqual(tabla.columnas, ["A", "B", "Columna 3"]);
    assert.deepEqual(tabla.filas, [["1", "", ""], ["2", "3", "4"]]);
  }
});

test("sanearBloques: una gráfica sin forma válida es de barras y tiene al menos una serie", () => {
  const [g] = sanearBloques([{ tipo: "grafica", forma: "radar", columnas: ["Mes"], filas: [["Ene"]] }], id);
  assert.equal(g.tipo, "grafica");
  if (g.tipo === "grafica") {
    assert.equal(g.forma, "barras");
    assert.deepEqual(g.columnas, ["Mes", "Valor"]);
    assert.deepEqual(g.filas, [["Ene", ""]]);
  }
});

test("sanearBloques: lo que no es arreglo es vacío", () => {
  assert.deepEqual(sanearBloques({ tipo: "texto" }), []);
  assert.deepEqual(sanearBloques(null), []);
});

test("numero: lee números como los escribe una persona", () => {
  assert.equal(numero("1,200"), 1200);
  assert.equal(numero("$3.5"), 3.5);
  assert.equal(numero("45 %"), 45);
  assert.equal(numero("1.234,5"), 1234.5);
  assert.equal(numero("3,5"), 3.5);
  assert.equal(numero("-12"), -12);
  assert.equal(numero("abc"), null);
  assert.equal(numero(""), null);
  assert.equal(numero("1-2"), null);
});

test("datosDeGrafica: columna 0 son etiquetas, el resto series; filas vacías fuera", () => {
  const d = datosDeGrafica(["Mes", "Ventas", ""], [["Ene", "10", "x"], ["", "", ""], ["Feb", "2,5", "3"]]);
  assert.deepEqual(d.series, [{ clave: "s0", nombre: "Ventas" }, { clave: "s1", nombre: "Serie 2" }]);
  assert.deepEqual(d.puntos, [
    { etiqueta: "Ene", s0: 10, s1: 0 },
    { etiqueta: "Feb", s0: 2.5, s1: 3 }
  ]);
});

const ejemplo: Bloque[] = [
  { id: "1", tipo: "titulo", texto: "Presupuesto" },
  { id: "2", tipo: "texto", texto: "Notas, con coma" },
  { id: "3", tipo: "tabla", titulo: "", columnas: ["Concepto", "Monto"], filas: [["Renta", "1,200"], ["", ""], ['Dicho "así"', "005"]] },
  { id: "4", tipo: "grafica", titulo: "Gasto", forma: "pastel", columnas: ["Concepto", "Monto"], filas: [["Renta", "1200"]] }
];

test("tablasDelBoard: nombra cada tabla por su título o por el encabezado anterior", () => {
  const t = tablasDelBoard(ejemplo);
  assert.deepEqual(t.map((x) => x.nombre), ["Presupuesto", "Gasto"]);
  assert.equal(t[0].filas.length, 2); // la fila vacía no se exporta
});

test("boardACsv: varias tablas una debajo de otra, con BOM y comillas", () => {
  const csv = boardACsv(ejemplo);
  assert.ok(csv.startsWith("﻿"));
  assert.equal(
    csv.slice(1),
    ["Presupuesto", "Concepto,Monto", 'Renta,"1,200"', '"Dicho ""así""",005', "", "Gasto", "Concepto,Monto", "Renta,1200"].join("\r\n")
  );
});

test("boardACsv: una sola tabla sale tal cual; sin tablas, el texto", () => {
  assert.equal(boardACsv([ejemplo[2]]).slice(1).split("\r\n")[0], "Concepto,Monto");
  assert.equal(boardACsv([ejemplo[0], ejemplo[1]]).slice(1), ["Contenido", "# Presupuesto", '"Notas, con coma"'].join("\r\n"));
});

test("celdaExcel: números como número, sin perder ceros a la izquierda", () => {
  assert.equal(celdaExcel("1,200"), 1200);
  assert.equal(celdaExcel("005"), "005");
  assert.equal(celdaExcel("Renta"), "Renta");
});

test("boardAHojas: una hoja Board con todo y una por tabla", () => {
  const h = boardAHojas("Mi board", ejemplo);
  assert.deepEqual(h.map((x) => x.nombre), ["Board", "Presupuesto", "Gasto"]);
  assert.deepEqual(h[1].filas, [["Concepto", "Monto"], ["Renta", 1200], ['Dicho "así"', "005"]]);
});

test("bloqueVacio: cada tipo nace editable", () => {
  for (const tipo of ["texto", "lista", "tareas", "tabla", "grafica", "separador"] as const) {
    const b = bloqueVacio(tipo, "x");
    assert.equal(b.tipo, tipo);
    assert.deepEqual(sanearBloques([b], id)[0], b);
  }
});

test("nombreDeArchivo: sin acentos ni símbolos", () => {
  assert.equal(nombreDeArchivo("Diseño: plan / Q1", "csv"), "Diseno-plan-Q1.csv");
  assert.equal(nombreDeArchivo("¡¿?!", "xlsx"), "board.xlsx");
});

test("xlsx: crc32, letras de columna y nombres de hoja", () => {
  assert.equal(crc32(new TextEncoder().encode("123456789")), 0xcbf43926);
  assert.equal(letraColumna(0), "A");
  assert.equal(letraColumna(25), "Z");
  assert.equal(letraColumna(26), "AA");
  assert.deepEqual(nombresDeHoja(["Plan", "plan", "a/b:c", "x".repeat(40)]), ["Plan", "plan (2)", "a b c", "x".repeat(31)]);
});

test("xlsx: el archivo es un zip que se abre y trae las hojas", (t) => {
  const datos = crearXlsx(boardAHojas("Mi board", ejemplo));
  const dir = mkdtempSync(join(tmpdir(), "xlsx-"));
  const ruta = join(dir, "b.xlsx");
  writeFileSync(ruta, datos);
  let lista: string;
  try {
    lista = execFileSync("unzip", ["-l", ruta], { encoding: "utf8" });
  } catch {
    t.skip("unzip no está disponible");
    return;
  }
  for (const parte of ["[Content_Types].xml", "xl/workbook.xml", "xl/worksheets/sheet3.xml", "xl/styles.xml"]) {
    assert.ok(lista.includes(parte), parte);
  }
  const hoja2 = execFileSync("unzip", ["-p", ruta, "xl/worksheets/sheet2.xml"], { encoding: "utf8" });
  assert.match(hoja2, /<c r="B2"><v>1200<\/v><\/c>/);
  assert.match(hoja2, /Dicho &quot;así&quot;/);
});

// ── D-216: imágenes y pizarra ────────────────────────────────────────────────

import { extremosDeFlecha, puntoDeBorde, elementoNuevo, ANCHO_PIZARRA } from "../../src/lib/domain/execution/board-bloques.ts";

const RUTA = "50d5a7b3-bf76-49da-a128-45b0ce23f301/foto-1.jpg";

test("imagen: solo con una ruta del bucket; ancho y proporción acotados", () => {
  const [ok, ...resto] = sanearBloques(
    [
      { tipo: "imagen", ruta: RUTA, ancho: 500, proporcion: 0, pie: "Fachada" },
      { tipo: "imagen", ruta: "https://otro.sitio/x.png" },
      { tipo: "imagen", ruta: "../../etc/passwd" }
    ],
    id
  );
  assert.equal(resto.length, 0);
  assert.deepEqual(ok, { id: ok.id, tipo: "imagen", ruta: RUTA, ancho: 100, proporcion: 0.1, pie: "Fachada" });
});

test("pizarra: flechas solo entre elementos que existen, sin repetir ni a sí mismos", () => {
  const [p] = sanearBloques(
    [
      {
        tipo: "pizarra",
        elementos: [
          { id: "a", forma: "caja", x: 10, y: 10, texto: "Inicio" },
          { id: "b", forma: "rombo", x: 400, y: 10, texto: "¿Sí?" },
          { id: "c", forma: "imagen", x: 0, y: 0 }
        ],
        flechas: [
          { de: "a", a: "b" },
          { de: "a", a: "b" },
          { de: "a", a: "a" },
          { de: "a", a: "zzz" },
          { de: "b", a: "a", punta: "ambas", texto: "no" }
        ]
      }
    ],
    id
  );
  assert.equal(p.tipo, "pizarra");
  if (p.tipo !== "pizarra") return;
  assert.deepEqual(p.elementos.map((e) => e.id), ["a", "b"]); // la imagen sin ruta no entra
  assert.deepEqual(p.flechas.map((f) => [f.de, f.a, f.punta]), [["a", "b", "fin"], ["b", "a", "ambas"]]);
});

test("pizarra: lo que llega sin coordenadas se acomoda en rejilla, dentro del ancho", () => {
  const [p] = sanearBloques([{ tipo: "pizarra", elementos: [{ texto: "1" }, { texto: "2" }, { texto: "3" }, { texto: "4" }] }], id);
  if (p.tipo !== "pizarra") throw new Error("no es pizarra");
  const [e1, e2, , e4] = p.elementos;
  assert.ok(e1 && e2 && e4);
  assert.equal(e1.y, e2.y);
  assert.ok(e4.y > e1.y);
  assert.ok(p.elementos.every((e) => e.x >= 0 && e.x + e.w <= ANCHO_PIZARRA));
  assert.ok(p.alto >= e4.y + e4.h);
});

test("pizarra: coordenadas fuera de la hoja se recortan", () => {
  const [p] = sanearBloques([{ tipo: "pizarra", alto: 99999, elementos: [{ id: "x", x: 5000, y: -20, w: 300, h: 100 }] }], id);
  if (p.tipo !== "pizarra") throw new Error("no es pizarra");
  assert.equal(p.elementos[0]?.x, ANCHO_PIZARRA - 300);
  assert.equal(p.elementos[0]?.y, 0);
  assert.equal(p.alto, 2400);
});

test("puntoDeBorde: rectángulo, elipse y rombo", () => {
  const caja = { ...elementoNuevo("caja", 0, 0, "c"), w: 200, h: 100 };
  assert.deepEqual(puntoDeBorde(caja, 1000, 50), { x: 200, y: 50 });
  assert.deepEqual(puntoDeBorde(caja, 100, -500), { x: 100, y: 0 });
  const elipse = { ...caja, forma: "elipse" as const };
  const p = puntoDeBorde(elipse, 100 + 70, 50 + 35);
  assert.ok(Math.abs(((p.x - 100) / 100) ** 2 + ((p.y - 50) / 50) ** 2 - 1) < 1e-9);
  const rombo = { ...caja, forma: "rombo" as const };
  assert.deepEqual(puntoDeBorde(rombo, 1000, 50), { x: 200, y: 50 });
});

test("extremosDeFlecha: de borde a borde", () => {
  const a = { ...elementoNuevo("caja", 0, 0, "a"), w: 100, h: 100 };
  const b = { ...elementoNuevo("caja", 300, 0, "b"), w: 100, h: 100 };
  assert.deepEqual(extremosDeFlecha(a, b), { x1: 100, y1: 50, x2: 300, y2: 50 });
});

test("textoPlano: la pizarra se cuenta con sus conexiones", () => {
  const [p] = sanearBloques(
    [{ tipo: "pizarra", titulo: "Flujo", elementos: [{ id: "a", texto: "Pedir", x: 0, y: 0 }, { id: "b", texto: "Pagar", x: 300, y: 0 }], flechas: [{ de: "a", a: "b" }] }],
    id
  );
  assert.equal(boardACsv([p!]).slice(1), ["Contenido", "[Pizarra: Flujo]", "- Pedir", "- Pagar", "Pedir → Pagar"].join("\r\n"));
});
