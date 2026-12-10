import { useState, useEffect, useMemo, useCallback } from "react";
import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import api from "../api/api";

function obtenerMesActualYYYYMM() {
  const ahora = new Date();
  const y = ahora.getFullYear();
  const m = String(ahora.getMonth() + 1).padStart(2, "0");
  return `${y}-${m}`;
}

function hoyISO() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function parseFechaLocal(isoStr) {
  if (!isoStr) return null;
  const limpia = String(isoStr)
    .replace("T", " ")
    .trim()
    .split(" ")[0]
    .slice(0, 10);
  const [y, m, d] = limpia.split("-").map(Number);
  if (!y || !m || !d) return null;
  return new Date(y, m - 1, d);
}

function obtenerClaveMes(isoStr) {
  const dt = parseFechaLocal(isoStr);
  if (!dt) return "";
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, "0");
  return `${y}-${m}`;
}

function formatearFechaCorta(isoStr) {
  const dt = parseFechaLocal(isoStr);
  if (!dt) return "—";
  const d = String(dt.getDate()).padStart(2, "0");
  const m = String(dt.getMonth() + 1).padStart(2, "0");
  const y = dt.getFullYear();
  return `${d}/${m}/${y}`;
}

function formatearNombreMes(yyyyMM) {
  if (!yyyyMM || !/^\d{4}-\d{2}$/.test(yyyyMM)) return "Mes seleccionado";
  const [y, m] = yyyyMM.split("-").map(Number);
  const dt = new Date(y, m - 1, 1);
  const texto = dt.toLocaleDateString("es-AR", {
    month: "long",
    year: "numeric",
  });
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}

function formatearMoneda(valor) {
  const num = Math.round(Number(valor || 0));
  return num.toLocaleString("es-AR", {
    style: "currency",
    currency: "ARS",
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  });
}

function extraerLista(raw, claveAlternativa) {
  if (Array.isArray(raw)) return raw;
  if (Array.isArray(raw?.data)) return raw.data;
  if (claveAlternativa && Array.isArray(raw?.[claveAlternativa])) {
    return raw[claveAlternativa];
  }
  return [];
}

function cargarImagenDataUrl(src) {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      try {
        const canvas = document.createElement("canvas");
        canvas.width = img.naturalWidth || img.width;
        canvas.height = img.naturalHeight || img.height;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.drawImage(img, 0, 0);
        resolve(canvas.toDataURL("image/png"));
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

const styles = {
  container: {
    color: "#f8fafc",
    fontFamily: "system-ui, -apple-system, sans-serif",
  },
  headerBar: {
    display: "flex",
    flexWrap: "wrap",
    justifyContent: "space-between",
    alignItems: "center",
    gap: "12px",
    marginBottom: "16px",
    paddingBottom: "12px",
    borderBottom: "1px solid rgba(148, 163, 184, 0.25)",
  },
  title: {
    margin: 0,
    fontSize: "1.25rem",
    fontWeight: "800",
    color: "#ffffff",
  },
  controlsGroup: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    gap: "10px",
  },
  label: {
    fontSize: "0.82rem",
    fontWeight: "700",
    color: "#e2e8f0",
  },
  inputMonth: {
    padding: "8px 11px",
    borderRadius: "8px",
    border: "1px solid #475569",
    backgroundColor: "#0f172a",
    color: "#f8fafc",
    fontSize: "0.88rem",
    fontWeight: "600",
  },
  btnInforme: {
    padding: "9px 16px",
    borderRadius: "8px",
    border: "none",
    background: "linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%)",
    color: "#ffffff",
    fontWeight: "800",
    fontSize: "0.86rem",
    cursor: "pointer",
    boxShadow: "0 4px 12px rgba(37, 99, 235, 0.35)",
    whiteSpace: "nowrap",
  },
  tableWrap: {
    width: "100%",
    overflowX: "auto",
    borderRadius: "10px",
    border: "1px solid rgba(148, 163, 184, 0.28)",
    backgroundColor: "#ffffff",
    color: "#0f172a",
  },
  table: {
    width: "100%",
    borderCollapse: "collapse",
    fontSize: "0.84rem",
    minWidth: "980px",
  },
  thPago: {
    backgroundColor: "#14532d",
    color: "#f0fdf4",
    padding: "9px 10px",
    textAlign: "left",
    fontWeight: "800",
    borderBottom: "2px solid #052e16",
    whiteSpace: "nowrap",
  },
  thTrabajo: {
    backgroundColor: "#1e293b",
    color: "#f8fafc",
    padding: "9px 10px",
    textAlign: "left",
    fontWeight: "800",
    borderBottom: "2px solid #0f172a",
    whiteSpace: "nowrap",
  },
  thDescripcion: {
    backgroundColor: "#1e293b",
    color: "#f8fafc",
    padding: "9px 12px",
    textAlign: "left",
    fontWeight: "800",
    borderBottom: "2px solid #0f172a",
    minWidth: "280px",
    width: "30%",
  },
  tdPago: {
    padding: "8px 10px",
    borderBottom: "1px solid #e2e8f0",
    backgroundColor: "#f0fdf4",
    verticalAlign: "top",
  },
  td: {
    padding: "8px 10px",
    borderBottom: "1px solid #e2e8f0",
    verticalAlign: "top",
  },
  tdDescripcion: {
    padding: "8px 12px",
    borderBottom: "1px solid #e2e8f0",
    verticalAlign: "top",
    minWidth: "280px",
    width: "30%",
    wordBreak: "break-word",
  },
  footerTotalRow: {
    backgroundColor: "#dcfce7",
    fontWeight: "900",
    color: "#14532d",
  },
};

export default function Resumen() {
  const [mesSeleccionado, setMesSeleccionado] = useState(() =>
    obtenerMesActualYYYYMM(),
  );
  const [trabajos, setTrabajos] = useState([]);
  const [pagos, setPagos] = useState([]);
  const [clientes, setClientes] = useState([]);
  const [tiposPago, setTiposPago] = useState([]);
  const [cargando, setCargando] = useState(true);
  const [generandoPdf, setGenerandoPdf] = useState(false);

  const cargarDatos = useCallback(async () => {
    setCargando(true);
    try {
      const [resTra, resPag, resCli, resTipos] = await Promise.all([
        api.get("/trabajos").catch((err) => {
          console.error("Error en GET /trabajos:", err);
          return { data: [] };
        }),
        api.get("/pagos").catch((err) => {
          console.error("Error en GET /pagos:", err);
          return { data: [] };
        }),
        api.get("/clientes").catch((err) => {
          console.error("Error en GET /clientes:", err);
          return { data: [] };
        }),
        api.get("/tipos_pago").catch((err) => {
          console.error("Error en GET /tipos_pago:", err);
          return { data: [] };
        }),
      ]);

      setTrabajos(extraerLista(resTra?.data, "trabajos"));
      setPagos(extraerLista(resPag?.data, "pagos"));
      setClientes(extraerLista(resCli?.data, "clientes"));
      setTiposPago(extraerLista(resTipos?.data, "tipos_pago"));
    } finally {
      setCargando(false);
    }
  }, []);

  useEffect(() => {
    cargarDatos();
  }, [cargarDatos]);

  const filasMes = useMemo(() => {
    const mapaClientes = new Map(
      clientes.map((c) => [
        Number(c.id),
        {
          nombre: c.nombre || `Cliente #${c.id}`,
          cuit: c.cuit || "—",
        },
      ]),
    );

    const mapaTiposPago = new Map(
      tiposPago.map((tp, idx) => [
        Number(tp.id ?? tp.tipo_pago_id ?? idx + 1),
        String(tp.nombre ?? tp.tipo ?? tp.descripcion ?? "Pago").trim(),
      ]),
    );

    // Filtramos por fecha de pago (prioritaria para el informe contable)
    const pagosDelMes = pagos
      .filter((pg) => obtenerClaveMes(pg.fecha) === mesSeleccionado)
      .sort((a, b) => {
        const fa = parseFechaLocal(a.fecha)?.getTime() || 0;
        const fb = parseFechaLocal(b.fecha)?.getTime() || 0;
        return fa - fb || Number(a.id || 0) - Number(b.id || 0);
      });

    // Cola de trabajos por cliente (ordenados por fecha) para vincular cuando corresponde
    const trabajosPorCliente = new Map();
    const trabajosOrdenados = [...trabajos].sort((a, b) => {
      const fa = parseFechaLocal(a.fecha)?.getTime() || 0;
      const fb = parseFechaLocal(b.fecha)?.getTime() || 0;
      return fa - fb || Number(a.id || 0) - Number(b.id || 0);
    });

    for (const tr of trabajosOrdenados) {
      const cid = Number(tr.cliente_id);
      const lista = trabajosPorCliente.get(cid) || [];
      lista.push(tr);
      trabajosPorCliente.set(cid, lista);
    }

    return pagosDelMes.map((pg) => {
      const cid = Number(pg.cliente_id);
      const infoCli = mapaClientes.get(cid);
      const clienteNombre =
        pg.cliente_nombre || infoCli?.nombre || `Cliente #${cid}`;
      const clienteCuit = pg.cliente_cuit || pg.cuit || infoCli?.cuit || "—";
      const tipoPagoNombre =
        pg.tipo_pago_nombre ||
        pg.tipo_pago ||
        mapaTiposPago.get(Number(pg.tipo_pago_id)) ||
        "—";
      const montoPagoNum = Number(pg.monto || 0);

      // Buscamos si existe un trabajo del mismo cliente en el mismo mes para asociar
      const colaTrabajos = trabajosPorCliente.get(cid) || [];
      const idxTrabajoMes = colaTrabajos.findIndex(
        (tr) => obtenerClaveMes(tr.fecha) === mesSeleccionado,
      );
      const trabajoAsociado =
        idxTrabajoMes >= 0 ? colaTrabajos.splice(idxTrabajoMes, 1)[0] : null;

      const esPagoAcumulado = !trabajoAsociado;

      return {
        key: `pg-${pg.id}`,
        fechaPago: pg.fecha,
        clienteNombre,
        clienteCuit,
        tipoPago: tipoPagoNombre,
        montoPago: montoPagoNum,
        esPagoAcumulado,
        fechaTrabajo: trabajoAsociado ? trabajoAsociado.fecha : null,
        campoNombre: trabajoAsociado
          ? trabajoAsociado.campo_nombre || "—"
          : "—",
        descripcionTexto: trabajoAsociado
          ? trabajoAsociado.descripcion || "—"
          : pg.observacion
            ? `Pago a cuenta / acumulado (${pg.observacion})`
            : "Pago a cuenta / acumulado",
        montoTrabajo: trabajoAsociado
          ? Number(trabajoAsociado.monto || 0)
          : null,
      };
    });
  }, [trabajos, pagos, clientes, tiposPago, mesSeleccionado]);

  const totalPagosMes = useMemo(
    () =>
      Math.round(
        filasMes.reduce((acc, f) => acc + Number(f.montoPago || 0), 0),
      ),
    [filasMes],
  );

  const handleCrearInformePDF = async () => {
    setGenerandoPdf(true);
    try {
      const doc = new jsPDF({
        orientation: "landscape",
        unit: "mm",
        format: "a4",
      });

      const pageWidth = doc.internal.pageSize.getWidth();
      const marginX = 14;
      let cursorY = 14;

      const logoDataUrl = await cargarImagenDataUrl("/logo.png");
      if (logoDataUrl) {
        try {
          doc.addImage(logoDataUrl, "PNG", marginX, cursorY - 2, 22, 16);
        } catch {
          // Continuar sin bloquear la generación del PDF
        }
      }

      const textoX = logoDataUrl ? marginX + 26 : marginX;
      doc.setFont("helvetica", "bold");
      doc.setFontSize(16);
      doc.setTextColor(15, 23, 42);
      doc.text("Alan Brogno", textoX, cursorY + 4);

      doc.setFont("helvetica", "bold");
      doc.setFontSize(12);
      doc.setTextColor(30, 41, 59);
      doc.text(
        `Resumen del mes de ${formatearNombreMes(mesSeleccionado)}`,
        textoX,
        cursorY + 10,
      );

      doc.setFont("helvetica", "normal");
      doc.setFontSize(9.5);
      doc.setTextColor(71, 85, 105);
      doc.text(
        `Fecha de emisión: ${formatearFechaCorta(hoyISO())}`,
        pageWidth - marginX,
        cursorY + 4,
        { align: "right" },
      );

      cursorY += 20;

      // Solo en el PDF incluimos el CUIT de cada cliente
      const head = [
        [
          "Fecha pago",
          "Cliente",
          "CUIT",
          "Tipo de pago",
          "Monto pago",
          "Fecha trabajo",
          "Campo",
          "Descripción",
          "Monto trabajo",
        ],
      ];

      const body =
        filasMes.length > 0
          ? filasMes.map((f) => [
              formatearFechaCorta(f.fechaPago),
              f.clienteNombre,
              f.clienteCuit,
              f.tipoPago,
              formatearMoneda(f.montoPago),
              f.fechaTrabajo ? formatearFechaCorta(f.fechaTrabajo) : "—",
              f.campoNombre,
              f.descripcionTexto,
              f.montoTrabajo != null ? formatearMoneda(f.montoTrabajo) : "—",
            ])
          : [
              [
                "—",
                "Sin pagos registrados en el mes seleccionado",
                "—",
                "—",
                formatearMoneda(0),
                "—",
                "—",
                "—",
                "—",
              ],
            ];

      autoTable(doc, {
        startY: cursorY,
        head,
        body,
        theme: "grid",
        styles: {
          fontSize: 8.2,
          cellPadding: 2.3,
          textColor: [15, 23, 42],
          overflow: "linebreak",
        },
        headStyles: {
          fillColor: [30, 41, 59],
          textColor: [255, 255, 255],
          fontStyle: "bold",
        },
        columnStyles: {
          4: { halign: "right" },
          7: { cellWidth: 66 },
          8: { halign: "right" },
        },
        margin: { left: marginX, right: marginX },
      });

      const finalY = (doc.lastAutoTable?.finalY || cursorY + 10) + 8;

      doc.setFillColor(220, 252, 231);
      doc.setDrawColor(22, 101, 52);
      doc.roundedRect(
        marginX,
        finalY - 4,
        pageWidth - marginX * 2,
        10,
        2,
        2,
        "FD",
      );

      doc.setFont("helvetica", "bold");
      doc.setFontSize(11);
      doc.setTextColor(20, 83, 45);
      doc.text(
        `Total de todos los pagos: ${formatearMoneda(totalPagosMes)}`,
        pageWidth - marginX - 4,
        finalY + 2.5,
        { align: "right" },
      );

      doc.save(`resumen-${mesSeleccionado}.pdf`);
    } catch (err) {
      console.error("Error generando PDF de resumen:", err);
    } finally {
      setGenerandoPdf(false);
    }
  };

  return (
    <div style={styles.container}>
      <div style={styles.headerBar}>
        <h2 style={styles.title}>
          Resumen — {formatearNombreMes(mesSeleccionado)}
        </h2>

        <div style={styles.controlsGroup}>
          <label htmlFor="filtro-mes-resumen" style={styles.label}>
            Mes:
          </label>
          <input
            id="filtro-mes-resumen"
            type="month"
            value={mesSeleccionado}
            onChange={(e) => {
              if (e.target.value) {
                setMesSeleccionado(e.target.value);
              }
            }}
            style={styles.inputMonth}
          />

          <button
            type="button"
            disabled={generandoPdf}
            onClick={handleCrearInformePDF}
            style={{
              ...styles.btnInforme,
              opacity: generandoPdf ? 0.65 : 1,
            }}
          >
            {generandoPdf ? "Generando PDF..." : "Crear informe"}
          </button>
        </div>
      </div>

      <div style={styles.tableWrap}>
        <table style={styles.table}>
          <thead>
            <tr>
              <th style={styles.thPago}>Fecha pago</th>
              <th style={styles.thPago}>Cliente</th>
              <th style={styles.thPago}>Tipo de pago</th>
              <th style={{ ...styles.thPago, textAlign: "right" }}>
                Monto pago
              </th>
              <th style={styles.thTrabajo}>Fecha trabajo</th>
              <th style={styles.thTrabajo}>Campo</th>
              <th style={styles.thDescripcion}>Descripción</th>
              <th style={{ ...styles.thTrabajo, textAlign: "right" }}>
                Monto trabajo
              </th>
            </tr>
          </thead>

          <tbody>
            {cargando ? (
              <tr>
                <td colSpan={8} style={{ ...styles.td, textAlign: "center" }}>
                  Cargando datos del mes...
                </td>
              </tr>
            ) : filasMes.length === 0 ? (
              <tr>
                <td colSpan={8} style={{ ...styles.td, textAlign: "center" }}>
                  No hay pagos registrados para{" "}
                  {formatearNombreMes(mesSeleccionado)}.
                </td>
              </tr>
            ) : (
              filasMes.map((f) => (
                <tr key={f.key}>
                  <td style={{ ...styles.tdPago, fontWeight: "700" }}>
                    {formatearFechaCorta(f.fechaPago)}
                  </td>
                  <td style={{ ...styles.tdPago, fontWeight: "700" }}>
                    {f.clienteNombre}
                  </td>
                  <td style={styles.tdPago}>{f.tipoPago}</td>
                  <td
                    style={{
                      ...styles.tdPago,
                      textAlign: "right",
                      fontWeight: "800",
                      color: "#14532d",
                    }}
                  >
                    {formatearMoneda(f.montoPago)}
                  </td>
                  <td style={styles.td}>
                    {f.fechaTrabajo ? formatearFechaCorta(f.fechaTrabajo) : "—"}
                  </td>
                  <td style={styles.td}>{f.campoNombre}</td>
                  <td
                    style={{
                      ...styles.tdDescripcion,
                      ...(f.esPagoAcumulado
                        ? { fontStyle: "italic", color: "#475569" }
                        : {}),
                    }}
                  >
                    {f.descripcionTexto}
                  </td>
                  <td
                    style={{
                      ...styles.td,
                      textAlign: "right",
                      fontWeight: f.montoTrabajo != null ? "700" : "400",
                      color: f.montoTrabajo != null ? "#0f172a" : "#64748b",
                    }}
                  >
                    {f.montoTrabajo != null
                      ? formatearMoneda(f.montoTrabajo)
                      : "—"}
                  </td>
                </tr>
              ))
            )}
          </tbody>

          <tfoot>
            <tr style={styles.footerTotalRow}>
              <td colSpan={7} style={{ ...styles.td, textAlign: "right" }}>
                Total de todos los pagos ({formatearNombreMes(mesSeleccionado)})
              </td>
              <td
                style={{
                  ...styles.td,
                  textAlign: "right",
                  fontSize: "0.94rem",
                }}
              >
                {formatearMoneda(totalPagosMes)}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}
