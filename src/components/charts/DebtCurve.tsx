"use client";

import { Area, CartesianGrid, ComposedChart, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { money, money0 } from "@/lib/format";
import ChartTooltip from "./ChartTooltip";
import { diaLargo } from "./format";

import type { FilaCurvaDeuda } from "@/lib/domain/money/curva-deuda.ts";

const MES_AÑO = new Intl.DateTimeFormat("es-MX", { month: "short", year: "2-digit", timeZone: "UTC" });
const t = (iso: string) => Date.parse(`${iso}T00:00:00Z`);
const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/**
 * Lo que falta de una deuda (o de todas) en el tiempo (D-213). Lo VIVIDO es
 * el área sólida, en escalón: el saldo cambia el día de un pago, no entre
 * pagos. Lo PROYECTADO va punteado y sin relleno: es una promesa, no un hecho.
 * El eje X es tiempo real, así un año sin pagos se ve como un año.
 */
export default function DebtCurve({ data, hoy, currency, locale }: { data: FilaCurvaDeuda[]; hoy: string; currency: string; locale: string }) {
  const filas = data.map((f) => ({ ...f, t: t(f.fecha) }));
  return (
    <div style={{ height: 240 }}>
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={filas} margin={{ top: 8, right: 8, bottom: 0, left: 8 }}>
          <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
          <XAxis
            dataKey="t"
            type="number"
            scale="time"
            domain={["dataMin", "dataMax"]}
            tickFormatter={(ms: number) => MES_AÑO.format(new Date(ms)).replace(".", "")}
            tick={{ fill: "var(--muted)", fontSize: 11 }}
            axisLine={{ stroke: "var(--chart-grid)" }}
            tickLine={false}
            minTickGap={28}
          />
          <YAxis
            tickFormatter={(v: number) => money0(v, currency, locale)}
            tick={{ fill: "var(--muted)", fontSize: 11 }}
            axisLine={false}
            tickLine={false}
            width={80}
            domain={[0, "auto"]}
          />
          <ReferenceLine x={t(hoy)} stroke="var(--muted)" strokeOpacity={0.5} label={{ value: "Hoy", position: "insideTopRight", fill: "var(--muted)", fontSize: 11 }} />
          <Tooltip
            cursor={{ stroke: "var(--muted)", strokeWidth: 1 }}
            content={({ active, payload }) => {
              const p = payload?.[0]?.payload as (FilaCurvaDeuda & { t: number }) | undefined;
              if (!active || !p) return null;
              const futuro = p.saldo === undefined;
              const valor = futuro ? p.proyectado ?? 0 : p.saldo ?? 0;
              return (
                <ChartTooltip
                  value={money(valor, currency, locale)}
                  label={`${futuro ? "Proyectado · " : ""}${diaLargo(iso(p.t))}`}
                  detail={!futuro && p.aportado !== undefined ? `Aportado hasta ahí ${money(p.aportado, currency, locale)}` : undefined}
                />
              );
            }}
          />
          <Area
            type="stepAfter"
            dataKey="saldo"
            stroke="var(--chart-1)"
            strokeWidth={2}
            fill="var(--chart-1)"
            fillOpacity={0.12}
            dot={false}
            activeDot={{ r: 4, fill: "var(--chart-1)", stroke: "var(--surface)", strokeWidth: 2 }}
            connectNulls={false}
            isAnimationActive={false}
          />
          <Line
            type="monotone"
            dataKey="proyectado"
            stroke="var(--chart-1)"
            strokeOpacity={0.7}
            strokeWidth={1.5}
            strokeDasharray="5 5"
            dot={false}
            activeDot={{ r: 3 }}
            connectNulls={false}
            isAnimationActive={false}
          />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}
