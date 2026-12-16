"use client";

// La gráfica de un bloque (D-215). Paleta categórica validada (8 tonos, orden
// fijo, nunca ciclados): cada serie conserva su color aunque cambien las
// demás. Una sola serie no lleva leyenda; dos o más, sí. Pastel: una serie,
// máximo 8 rebanadas y el resto se agrupa en «Otros».

import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { datosDeGrafica, MAX_SERIES, type FormaGrafica } from "@/lib/domain/execution/board-bloques.ts";

const fmt = new Intl.NumberFormat("es", { maximumFractionDigits: 2 });
const color = (i: number) => `var(--bd-serie-${(i % MAX_SERIES) + 1})`;

interface ItemTooltip {
  name?: string | number;
  value?: number | string;
  color?: string;
  payload?: { fill?: string };
}

function Globo({ active, payload, label }: { active?: boolean; payload?: ItemTooltip[]; label?: string | number }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="chart-tooltip bd-globo" role="status">
      {label !== undefined && label !== "" && <div className="bd-globo-etiqueta">{label}</div>}
      {payload.map((p, i) => (
        <div key={i} className="bd-globo-fila">
          <span className="bd-globo-muestra" style={{ background: p.color ?? p.payload?.fill }} aria-hidden />
          <span>{p.name}</span>
          <b>{typeof p.value === "number" ? fmt.format(p.value) : p.value}</b>
        </div>
      ))}
    </div>
  );
}

export default function Grafica({ forma, columnas, filas, titulo }: { forma: FormaGrafica; columnas: string[]; filas: string[][]; titulo: string }) {
  const { puntos, series: todas } = datosDeGrafica(columnas, filas);
  const series = todas.slice(0, forma === "pastel" ? 1 : MAX_SERIES);

  if (!puntos.length || !series.length) {
    return <p className="bd-grafica-vacia">Añade datos para ver la gráfica.</p>;
  }

  const ejes = (
    <>
      <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
      <XAxis dataKey="etiqueta" tick={{ fill: "var(--muted)", fontSize: 11 }} axisLine={{ stroke: "var(--chart-grid)" }} tickLine={false} minTickGap={8} />
      <YAxis tickFormatter={(v: number) => fmt.format(v)} tick={{ fill: "var(--muted)", fontSize: 11 }} axisLine={false} tickLine={false} width={48} />
      <Tooltip content={<Globo />} cursor={forma === "barras" ? { fill: "var(--chart-grid)" } : { stroke: "var(--muted)", strokeDasharray: "3 3" }} />
      {series.length > 1 && <Legend wrapperStyle={{ fontSize: 12, color: "var(--muted)" }} iconType="circle" iconSize={8} />}
    </>
  );
  const margen = { top: 8, right: 8, bottom: 0, left: 0 };

  let cuerpo: React.ReactNode;
  if (forma === "pastel") {
    const s = series[0]!;
    let rebanadas = puntos
      .map((p) => ({ name: String(p.etiqueta || "—"), value: Number(p[s.clave]) }))
      .filter((r) => r.value > 0);
    if (rebanadas.length > MAX_SERIES) {
      const orden = [...rebanadas].sort((a, b) => b.value - a.value);
      const resto = orden.slice(MAX_SERIES - 1).reduce((acc, r) => acc + r.value, 0);
      rebanadas = [...orden.slice(0, MAX_SERIES - 1), { name: "Otros", value: resto }];
    }
    const total = rebanadas.reduce((a, r) => a + r.value, 0);
    if (!rebanadas.length) return <p className="bd-grafica-vacia">El pastel necesita valores mayores que cero.</p>;
    return (
      <div className="bd-pastel">
        <div className="bd-grafica-lienzo bd-pastel-lienzo" role="img" aria-label={`${titulo || "Gráfica de pastel"}: ${rebanadas.map((r) => `${r.name} ${fmt.format(r.value)}`).join(", ")}`}>
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie data={rebanadas} dataKey="value" nameKey="name" innerRadius="55%" outerRadius="85%" paddingAngle={1} stroke="var(--surface)" strokeWidth={2} isAnimationActive={false}>
                {rebanadas.map((_, i) => (
                  <Cell key={i} fill={color(i)} />
                ))}
              </Pie>
              <Tooltip content={<Globo />} />
            </PieChart>
          </ResponsiveContainer>
        </div>
        <ul className="bd-leyenda">
          {rebanadas.map((r, i) => (
            <li key={r.name + i}>
              <span className="bd-globo-muestra" style={{ background: color(i) }} aria-hidden />
              <span className="bd-leyenda-nombre">{r.name}</span>
              <b>{fmt.format(r.value)}</b>
              <span className="bd-leyenda-pct">{Math.round((r.value / total) * 100)} %</span>
            </li>
          ))}
        </ul>
      </div>
    );
  } else if (forma === "lineas") {
    cuerpo = (
      <LineChart data={puntos} margin={margen}>
        {ejes}
        {series.map((s, i) => (
          <Line key={s.clave} type="monotone" dataKey={s.clave} name={s.nombre} stroke={color(i)} strokeWidth={2} dot={{ r: 3, strokeWidth: 0, fill: color(i) }} activeDot={{ r: 5, stroke: "var(--surface)", strokeWidth: 2 }} isAnimationActive={false} />
        ))}
      </LineChart>
    );
  } else if (forma === "area") {
    cuerpo = (
      <AreaChart data={puntos} margin={margen}>
        {ejes}
        {series.map((s, i) => (
          <Area key={s.clave} type="monotone" dataKey={s.clave} name={s.nombre} stroke={color(i)} strokeWidth={2} fill={color(i)} fillOpacity={0.16} isAnimationActive={false} />
        ))}
      </AreaChart>
    );
  } else {
    cuerpo = (
      <BarChart data={puntos} margin={margen} barCategoryGap="24%" barGap={2}>
        {ejes}
        {series.map((s, i) => (
          <Bar key={s.clave} dataKey={s.clave} name={s.nombre} fill={color(i)} maxBarSize={28} radius={[4, 4, 0, 0]} isAnimationActive={false} />
        ))}
      </BarChart>
    );
  }

  return (
    <>
      <div className="bd-grafica-lienzo" role="img" aria-label={titulo || "Gráfica"}>
        <ResponsiveContainer width="100%" height="100%">
          {cuerpo as React.ReactElement}
        </ResponsiveContainer>
      </div>
      {todas.length > series.length && <p className="bd-ayuda">Se muestran las primeras {series.length} series.</p>}
    </>
  );
}
