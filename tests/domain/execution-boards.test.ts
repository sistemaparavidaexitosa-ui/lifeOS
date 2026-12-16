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
