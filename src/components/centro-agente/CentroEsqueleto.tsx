// La forma del Centro mientras llega (D-211). Server Component, sin JS:
// viaja en el PRIMER HTML, antes que nada de la app, para que al abrir la app
// lo primero que se vea sea el Centro — nunca Home asomando por detrás.
//
// Copia la geometría de `CentroAgente` (cabecera, hilo, compositor) con las
// mismas clases, así el cambio al Centro de verdad no mueve ni un píxel: solo
// los bloques grises se vuelven contenido.

/** Los bloques de «Hoy» cargando. También los usa `CentroAgente` al abrirse con el botón. */
export function BloquesEsqueleto() {
  return (
    <>
      <div className="ag-esq-linea" style={{ width: "42%" }} />
      <div className="ag-esqueleto" />
      <div className="ag-esqueleto ag-esqueleto-bajo" />
      <div className="ag-esq-chips">
        <span className="ag-esq-chip" />
        <span className="ag-esq-chip" />
        <span className="ag-esq-chip" />
      </div>
    </>
  );
}

export default function CentroEsqueleto() {
  return (
    <div className="ag-shell ag-shell-esqueleto" role="status" aria-busy="true" aria-label="Abriendo el Centro">
      <header className="ag-cabecera">
        <span className="ag-logo">
          <span className="ag-logo-marca" aria-hidden>
            ✓
          </span>
          LifeOS
        </span>
        {/* El hueco del botón cerrar: misma altura de cabecera que el Centro real. */}
        <span className="ag-cerrar" aria-hidden />
      </header>
      <main className="ag-hilo" aria-hidden>
        <BloquesEsqueleto />
      </main>
      <div className="ag-pie" aria-hidden>
        <div className="ag-composer ag-composer-esqueleto">
          <span className="ag-mas" />
          <span className="ag-esq-linea" style={{ flex: 1, width: "auto", margin: "0 8px" }} />
          <span className="ag-enviar" style={{ opacity: 0.4 }} />
        </div>
      </div>
    </div>
  );
}
