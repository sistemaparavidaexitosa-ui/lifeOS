import { test } from "node:test";
import assert from "node:assert/strict";
import {
  ajustarFormula,
  calcular,
  desplazarFormula,
  formulaParaExcel,
  insertarOBorrar,
  leerClave,
  leerTsv,
  aTsv,
  letra,
  mostrar,
  formatoDe,
  sanearHoja,
  valorLiteral,
  valoresVisibles,
  type DatosHoja,
  type Valor
} from "../../src/lib/domain/execution/hoja-calculo.ts";

function hoja(celdas: Record<string, string>, columnas = 10, filas = 20): DatosHoja {
  return { columnas, filas, celdas, estilos: {}, anchos: [] };
}
function val(celdas: Record<string, string>, k: string): Valor {
  const p = leerClave(k)!;
  return calcular(hoja(celdas)).valor(p.c, p.r);
}

test("claves y letras de columna", () => {
  assert.equal(letra(0), "A");
  assert.equal(letra(25), "Z");
  assert.equal(letra(26), "AA");
  assert.deepEqual(leerClave("B3"), { c: 1, r: 2 });
  assert.deepEqual(leerClave("aa10"), { c: 26, r: 9 });
  assert.equal(leerClave("A0"), null);
});

test("literales: números con formato, porcentajes, códigos con ceros y lógicos", () => {
  assert.equal(valorLiteral("1,234.50"), 1234.5);
  assert.equal(valorLiteral("$1,200"), 1200);
  assert.equal(valorLiteral("15%"), 0.15);
  assert.equal(valorLiteral("007"), "007");
  assert.equal(valorLiteral("'123"), "123");
  assert.equal(valorLiteral("verdadero"), true);
  assert.equal(valorLiteral("hola"), "hola");
  assert.equal(valorLiteral("  "), null);
});

test("aritmética con la precedencia de Excel", () => {
  assert.equal(val({ A1: "=1+2*3" }, "A1"), 7);
  assert.equal(val({ A1: "=(1+2)*3" }, "A1"), 9);
  assert.equal(val({ A1: "=-2^2" }, "A1"), 4);
  assert.equal(val({ A1: "=2^3^2" }, "A1"), 64);
  assert.equal(val({ A1: "=50%*10" }, "A1"), 5);
  assert.equal(val({ A1: '="a"&1+1' }, "A1"), "a2");
  assert.equal(val({ A1: "=1/0" }, "A1").constructor, Object);
  assert.deepEqual(val({ A1: "=1/0" }, "A1"), { error: "#¡DIV/0!" });
  assert.deepEqual(val({ A1: '="x"+1' }, "A1"), { error: "#¡VALOR!" });
  assert.deepEqual(val({ A1: "=1+" }, "A1"), { error: "#¡ERROR!" });
});

test("referencias, rangos y celdas vacías", () => {
  const c = { A1: "10", A2: "20", A3: "texto", B1: "=A1*2", B2: "=A1+A9", B3: "=A9" };
  assert.equal(val(c, "B1"), 20);
  assert.equal(val(c, "B2"), 10);
  assert.equal(val(c, "B3"), 0, "una fórmula que apunta a una vacía vale 0");
  assert.equal(val({ ...c, C1: "=SUMA(A1:A5)" }, "C1"), 30, "el texto de un rango no cuenta");
  assert.equal(val({ ...c, C1: "=sum(a1:a2)" }, "C1"), 30, "nombres en inglés y minúsculas");
  assert.equal(val({ ...c, C1: "=SUMA($A$1:A2;5)" }, "C1"), 35, "con «$» y «;»");
});

test("funciones", () => {
  const c = { A1: "4", A2: "8", A3: "", A4: "x", A5: "6" };
  const f = (formula: string) => val({ ...c, J1: formula }, "J1");
  assert.equal(f("=PROMEDIO(A1:A5)"), 6);
  assert.equal(f("=MIN(A1:A5)"), 4);
  assert.equal(f("=MAX(A1:A5)"), 8);
  assert.equal(f("=CONTAR(A1:A5)"), 3);
  assert.equal(f("=CONTARA(A1:A5)"), 4);
  assert.equal(f("=MEDIANA(A1:A5)"), 6);
  assert.equal(f("=PRODUCTO(A1;A2)"), 32);
  assert.equal(f('=SI(A1>3;"alto";"bajo")'), "alto");
  assert.equal(f("=SI(A1>5;1)"), false);
  assert.equal(f("=Y(A1>1;A2>1)"), true);
  assert.equal(f("=O(A1>10;A2>10)"), false);
  assert.equal(f("=NO(A1>10)"), true);
  assert.equal(f("=REDONDEAR(1.005;2)"), 1.01);
  assert.equal(f("=REDONDEAR.MAS(1.21;1)"), 1.3);
  assert.equal(f("=REDONDEAR.MENOS(-1.29;1)"), -1.2);
  assert.equal(f("=RAÍZ(16)"), 4, "con acento");
  assert.equal(f("=ENTERO(-1.5)"), -2);
  assert.equal(f("=RESIDUO(-3;5)"), 2, "con el signo del divisor, como Excel");
  assert.equal(f("=SI.ERROR(1/0;0)"), 0);
  assert.equal(f('=CONCATENAR("a";A1;"b")'), "a4b");
  assert.equal(f("=MAYUSC(A4)"), "X");
  assert.equal(f("=LARGO(A4)"), 1);
  assert.deepEqual(f("=NOEXISTE(1)"), { error: "#¿NOMBRE?" });
  assert.deepEqual(f("=PROMEDIO(A3)"), { error: "#¡DIV/0!" });
});

test("SUMAR.SI, CONTAR.SI y PROMEDIO.SI con criterios", () => {
  const c = { A1: "Renta", B1: "100", A2: "Comida", B2: "50", A3: "renta", B3: "25", A4: "Otro", B4: "x" };
  const f = (formula: string) => val({ ...c, J1: formula }, "J1");
  assert.equal(f('=SUMAR.SI(A1:A4;"renta";B1:B4)'), 125, "sin distinguir mayúsculas");
  assert.equal(f('=SUMAR.SI(B1:B4;">40")'), 150);
  assert.equal(f('=CONTAR.SI(B1:B4;"<>100")'), 3);
  assert.equal(f('=CONTAR.SI(A1:A4;"<>")'), 4);
  assert.equal(f('=PROMEDIO.SI(A1:A4;"Renta";B1:B4)'), 62.5);
  assert.equal(f("=CONTAR.SI(B1:B4;50)"), 1);
});

test("referencias circulares no cuelgan: #¡CIRC!", () => {
  assert.deepEqual(val({ A1: "=B1", B1: "=A1+1" }, "A1"), { error: "#¡CIRC!" });
  assert.deepEqual(val({ A1: "=SUMA(A1:A3)" }, "A1"), { error: "#¡CIRC!" });
  // Una cadena larga sin ciclo sí se resuelve.
  const c: Record<string, string> = { A1: "1" };
  for (let r = 2; r <= 300; r++) c[`A${r}`] = `=A${r - 1}+1`;
  assert.equal(calcular(hoja(c, 2, 300)).valor(0, 299), 300);
});

test("mostrar: General sin ruido; número, moneda y porcentaje; formato deducido", () => {
  assert.equal(mostrar(0.1 + 0.2, null), "0.3");
  assert.equal(mostrar(2025, null), "2025", "un año no lleva separador de miles");
  assert.equal(mostrar(1234.5, "numero"), "1,234.50");
  assert.equal(mostrar(1234.5, "moneda"), "$1,234.50");
  assert.equal(mostrar(0.155, "porcentaje"), "15.5%");
  assert.equal(mostrar(true, null), "VERDADERO");
  assert.equal(formatoDe("$1,200", undefined), "moneda");
  assert.equal(formatoDe("15%", undefined), "porcentaje");
  assert.equal(formatoDe("15%", { f: "numero" }), "numero");
});

test("copiar una fórmula mueve lo relativo y respeta «$»", () => {
  assert.equal(desplazarFormula("=A1+$B$1+C$2+$D3", 1, 2), "=B3+$B$1+D$2+$D5");
  assert.equal(desplazarFormula("=SUMA(A1:A3)", 1, 0), "=SUMA(B1:B3)");
  assert.equal(desplazarFormula("=A1", -1, 0), "=#¡REF!");
  assert.equal(desplazarFormula('="A1"&A1', 0, 1), '="A1"&A2', "lo de dentro de comillas no se toca");
  assert.equal(desplazarFormula("hola", 1, 1), "hola");
});

test("insertar y borrar filas/columnas ajusta referencias como Excel", () => {
  assert.equal(ajustarFormula("=A1+A5+SUMA(A2:A8)", "fila", 2, 2), "=A1+A7+SUMA(A2:A10)");
  assert.equal(ajustarFormula("=A1+A5", "fila", 4, -1), "=A1+#¡REF!");
  assert.equal(ajustarFormula("=SUMA(A2:A8)", "fila", 3, -2), "=SUMA(A2:A6)");
  assert.equal(ajustarFormula("=SUMA(A2:A3)", "fila", 1, -2), "=#¡REF!".replace("=#", "=SUMA(#").concat(")"));
  assert.equal(ajustarFormula("=SUMA(A5:A9)", "fila", 3, -3), "=SUMA(A4:A6)", "un rango que empieza en lo borrado se encoge");
  assert.equal(ajustarFormula("=B1*C1", "columna", 1, 1), "=C1*D1");

  const h = insertarOBorrar(hoja({ A1: "1", A2: "2", A3: "=SUMA(A1:A2)", B3: "=A3" }, 3, 5), "fila", 1, 1);
  assert.equal(h.filas, 6);
  assert.deepEqual(h.celdas, { A1: "1", A3: "2", A4: "=SUMA(A1:A3)", B4: "=A4" });
  const h2 = insertarOBorrar(hoja({ A1: "1", B1: "2", C1: "=A1+B1" }, 3, 2), "columna", 1, -1);
  assert.equal(h2.columnas, 2);
  assert.deepEqual(h2.celdas, { A1: "1", B1: "=A1+#¡REF!" });
});

test("fórmulas hacia Excel: nombres en inglés, coma y lógicos", () => {
  assert.equal(formulaParaExcel('=SI(SUMA(A1:A3;B1)>10;"sí, mucho";VERDADERO)'), 'IF(SUM(A1:A3,B1)>10,"sí, mucho",TRUE)');
  assert.equal(formulaParaExcel("=raíz(A1)+SUMAR.SI(A1:A3;\">1\")"), 'SQRT(A1)+SUMIF(A1:A3,">1")');
  assert.equal(formulaParaExcel("=A1+#¡REF!"), "A1+#REF!");
});

test("saneado: de la base, de la IA y basura", () => {
  const a = sanearHoja({ columnas: 3, filas: 4, celdas: { A1: "x", b2: "=A1", ZZZ9: "no", A1000000: "no", C3: "  " }, estilos: { A1: { b: true, f: "moneda", a: "der", raro: 1 }, B2: { f: "otro" } }, anchos: [10, 2000, "90"] });
  assert.deepEqual(a.celdas, { A1: "x", B2: "=A1" });
  assert.deepEqual(a.estilos, { A1: { b: true, f: "moneda", a: "der" } });
  assert.deepEqual(a.anchos, [48, 480, 90]);
  assert.equal(a.columnas, 3);

  const ia = sanearHoja({ columnas: ["Concepto", "Monto"], filas: [["Renta", 12000], ["Total", "=SUMA(B2:B2)"]] });
  assert.deepEqual(ia.celdas, { A1: "Concepto", B1: "Monto", A2: "Renta", B2: "12000", A3: "Total", B3: "=SUMA(B2:B2)" });
  assert.ok(ia.filas >= 6 && ia.columnas >= 3, "deja espacio libre alrededor");
  assert.deepEqual(valoresVisibles(ia), [["Concepto", "Monto"], ["Renta", "12000"], ["Total", "12000"]]);

  const vacia = sanearHoja({});
  assert.equal(vacia.columnas, 6);
  assert.deepEqual(vacia.celdas, {});
});

test("TSV de Excel/Sheets: ida y vuelta, con tabuladores y saltos dentro de comillas", () => {
  const filas = [["a", "b\tc"], ['d "e"', "línea 1\nlínea 2"], ["", "x"]];
  assert.deepEqual(leerTsv(aTsv(filas)), filas);
  assert.deepEqual(leerTsv("1\t2\r\n3\t4\r\n"), [["1", "2"], ["3", "4"]]);
});

import { pegar, rellenar, limpiar, autosuma, admiteReferencia, funcionesSugeridas, nombreRango, rangoEntre } from "../../src/lib/domain/execution/hoja-calculo.ts";

test("pegar: de fuera tal cual, de dentro desplazando fórmulas, y un valor llena un rango", () => {
  const h = hoja({ A1: "1" }, 3, 3);
  const fuera = pegar(h, { c: 1, r: 2 }, [["=A1", "x"], ["2", ""]]);
  assert.deepEqual(fuera.celdas, { A1: "1", B3: "=A1", C3: "x", B4: "2" });
  assert.equal(fuera.filas, 4, "crece para que quepa");
  const dentro = pegar(h, { c: 1, r: 1 }, [["=A1"]], { origen: { c: 1, r: 0 }, estilos: [[{ b: true }]] });
  assert.deepEqual(dentro.celdas, { A1: "1", B2: "=A2" });
  assert.deepEqual(dentro.estilos, { B2: { b: true } });
  const lleno = pegar(h, { c: 0, r: 0 }, [["=$A$1*2"]], { llenar: { c1: 1, r1: 0, c2: 2, r2: 1 } });
  assert.equal(Object.keys(lleno.celdas).length, 5);
  assert.equal(lleno.celdas.C2, "=$A$1*2");
});

test("rellenar: fórmulas desplazadas, series y repetición", () => {
  const h = hoja({ A1: "1", A2: "2", B1: "=A1*10", C1: "x" }, 3, 3);
  const v = rellenar(h, { c1: 0, r1: 0, c2: 0, r2: 1 }, { c1: 0, r1: 0, c2: 0, r2: 4 });
  assert.deepEqual([v.celdas.A3, v.celdas.A4, v.celdas.A5], ["3", "4", "5"], "la serie sigue");
  assert.equal(v.filas, 5);
  const f = rellenar(h, { c1: 1, r1: 0, c2: 1, r2: 0 }, { c1: 1, r1: 0, c2: 1, r2: 2 });
  assert.deepEqual([f.celdas.B2, f.celdas.B3], ["=A2*10", "=A3*10"]);
  const t = rellenar(h, { c1: 2, r1: 0, c2: 2, r2: 0 }, { c1: 2, r1: 0, c2: 4, r2: 0 });
  assert.deepEqual([t.celdas.D1, t.celdas.E1], ["x", "x"], "hacia la derecha");
  const arriba = rellenar(h, { c1: 0, r1: 0, c2: 0, r2: 1 }, { c1: 0, r1: 0, c2: 0, r2: 1 });
  assert.deepEqual(arriba.celdas, h.celdas);
  assert.deepEqual(limpiar(h, { c1: 0, r1: 0, c2: 1, r2: 0 }).celdas, { A2: "2", C1: "x" });
});

test("autosuma, puntos donde va una referencia y funciones sugeridas", () => {
  const h = hoja({ A1: "Monto", A2: "10", A3: "20", B4: "5", C4: "6" }, 5, 6);
  assert.equal(autosuma(h, { c: 0, r: 3 }), "=SUMA(A2:A3)");
  assert.equal(autosuma(h, { c: 3, r: 3 }), "=SUMA(B4:C4)");
  assert.equal(autosuma(h, { c: 4, r: 0 }), "=SUMA()");
  assert.ok(admiteReferencia("=", 1));
  assert.ok(admiteReferencia("=SUMA(", 6));
  assert.ok(admiteReferencia("=A1 + ", 6));
  assert.ok(!admiteReferencia("=A1", 3));
  assert.ok(!admiteReferencia("hola+", 5));
  assert.deepEqual(funcionesSugeridas("=SU", 3), { desde: 1, nombres: ["SUMA", "SUMAR.SI"] });
  assert.deepEqual(funcionesSugeridas("=A1+prom", 8)?.nombres, ["PROMEDIO", "PROMEDIO.SI"]);
  assert.equal(funcionesSugeridas("hola", 4), null);
  assert.equal(nombreRango(rangoEntre({ c: 2, r: 3 }, { c: 0, r: 0 })), "A1:C4");
});

import { normalizarFormula } from "../../src/lib/domain/execution/hoja-calculo.ts";

test("normalizar al guardar: nombres en español y mayúsculas, sin tocar textos", () => {
  assert.equal(normalizarFormula("=suma(b1:b2)"), "=SUMA(B1:B2)");
  assert.equal(normalizarFormula('=if(a1>1;"si";true)+raiz(4)'), '=SI(A1>1;"si";VERDADERO)+RAIZ(4)');
  assert.equal(normalizarFormula('="suma(b1)"&b1'), '="suma(b1)"&B1');
  assert.equal(normalizarFormula("=noexiste(1)"), "=noexiste(1)", "lo desconocido se deja para que se vea el error");
  assert.equal(normalizarFormula("hola"), "hola");
  assert.equal(normalizarFormula("=1+"), "=1+");
});

import { datosDeRango, leerRango, sanearHoja as sanear2, insertarOBorrar as ib2 } from "../../src/lib/domain/execution/hoja-calculo.ts";

test("D-218: datos de una gráfica desde un rango (encabezados, fórmulas, una sola columna)", () => {
  const h = hoja({ A1: "Mes", B1: "Ventas", C1: "Gastos", A2: "Ene", B2: "$1,200", C2: "=B2/2", A3: "Feb", B3: "1500", C3: "x", A4: "", B4: "" });
  assert.deepEqual(datosDeRango(h, leerRango("A1:C4")!), {
    columnas: ["Mes", "Ventas", "Gastos"],
    filas: [["Ene", "1200", "600"], ["Feb", "1500", ""]]
  });
  // Sin encabezados (todo números): series por letra.
  const n = hoja({ A1: "Ene", B1: "3", A2: "Feb", B2: "4" });
  assert.deepEqual(datosDeRango(n, leerRango("A1:B2")!).columnas, ["", "B"]);
  // Una columna: etiquetas 1, 2, 3; el porcentaje como 15, no 0.15.
  const u = hoja({ B1: "15%", B2: "30%" });
  assert.deepEqual(datosDeRango(u, leerRango("B1:B2")!), { columnas: ["", "B"], filas: [["1", "15"], ["2", "30"]] });
  assert.equal(leerRango("$A$1:b3")?.r2, 2);
  assert.equal(leerRango("hola"), null);
});

test("D-218: las gráficas de la hoja se sanean y siguen a sus datos al insertar o borrar", () => {
  const s = sanear2({ celdas: { A1: "x" }, graficas: [{ id: "g1", forma: "lineas", rango: "a1:b4", titulo: "T" }, { rango: "nada" }, { forma: "raro", rango: "C1:C2" }] });
  assert.deepEqual(s.graficas, [
    { id: "g1", titulo: "T", forma: "lineas", rango: "A1:B4" },
    { id: "g2", titulo: "", forma: "barras", rango: "C1:C2" }
  ]);
  const h = { ...hoja({ A1: "x" }), graficas: [{ id: "a", titulo: "", forma: "barras" as const, rango: "A1:B4" }, { id: "b", titulo: "", forma: "barras" as const, rango: "A6:B6" }] };
  const mas = ib2(h, "fila", 0, 1);
  assert.deepEqual(mas.graficas?.map((g) => g.rango), ["A2:B5", "A7:B7"]);
  const menos = ib2(h, "fila", 5, -1);
  assert.deepEqual(menos.graficas?.map((g) => g.rango), ["A1:B4"], "la que se quedó sin datos se va");
});

import { cambiarAlto, cambiarAncho, darEstilo, todasCon } from "../../src/lib/domain/execution/hoja-calculo.ts";

test("D-221: negritas, ajustar texto y alineación en un rango; anchos y altos", () => {
  const h = hoja({ A1: "a", B2: "b" });
  const g = { c1: 0, r1: 0, c2: 1, r2: 1 };
  const con = darEstilo(h, g, { b: true, w: true });
  assert.equal(todasCon(con, g, "b"), true);
  assert.deepEqual(con.estilos.B1, { b: true, w: true }, "también las vacías: lo que se escriba después sale en negritas");
  const sin = darEstilo(con, g, { b: false, w: false });
  assert.deepEqual(sin.estilos, {}, "quitar todo no deja estilos vacíos");
  assert.equal(darEstilo(h, g, { a: "centro" }).estilos.A1?.a, "centro");
  assert.deepEqual(cambiarAncho(h, 1, 2, 9999).anchos.slice(0, 3), [112, 480, 480]);
  const alto = cambiarAlto(h, 2, 3, 60);
  assert.deepEqual(alto.altos, { "2": 60, "3": 60 });
  assert.equal(cambiarAlto(alto, 2, 3, null).altos, undefined);
});

test("D-221: los altos y ajustar texto se sanean y siguen a sus filas", () => {
  const s = sanear2({ celdas: { A1: "x" }, filas: 10, estilos: { A1: { w: true, x: 1 } }, altos: { "2": 70, "99": 50, "x": 3, "4": 5 } });
  assert.deepEqual(s.estilos.A1, { w: true });
  assert.deepEqual(s.altos, { "2": 70, "4": 22 });
  assert.deepEqual(ib2(s, "fila", 0, 2).altos, { "4": 70, "6": 22 });
  assert.deepEqual(ib2(s, "fila", 2, -1).altos, { "3": 22 }, "la fila borrada se lleva su alto");
});
