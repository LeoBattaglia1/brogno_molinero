import { useState, useEffect, useMemo, useCallback } from "react";
import { createPortal } from "react-dom";
import api from "../api/api";

const TIPOS_PAGO_RESPALDO = [
  { id: 1, nombre: "Efectivo" },
  { id: 2, nombre: "Transferencia" },
  { id: 3, nombre: "Cheque" },
];

const ESTADOS_CHEQUE = [
  {
    key: "pendiente",
    label: "Pendiente",
    bg: "#fef3c7",
    color: "#92400e",
    border: "#fcd34d",
  },
  {
    key: "cobrado",
    label: "Cobrado",
    bg: "#dcfce7",
    color: "#166534",
    border: "#86efac",
  },
  {
    key: "endosado",
    label: "Endosados",
    bg: "#ecfdf5",
    color: "#14532d",
    border: "#a7f3d0",
  },
];

function hoyISO() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function parseFechaLocal(isoStr) {
  if (!isoStr) return null;
  const limpia = String(isoStr).slice(0, 10);
  const [y, m, d] = limpia.split("-").map(Number);
  if (!y || !m || !d) return null;
  return new Date(y, m - 1, d);
}

function formatearFechaCorta(isoStr) {
  const dt = parseFechaLocal(isoStr);
  if (!dt) return "—";
  const d = String(dt.getDate()).padStart(2, "0");
  const m = String(dt.getMonth() + 1).padStart(2, "0");
  const y = dt.getFullYear();
  return `${d}/${m}/${y}`;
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

function normalizarTiposPago(rawData) {
  const arr = Array.isArray(rawData)
    ? rawData
    : Array.isArray(rawData?.data)
      ? rawData.data
      : Array.isArray(rawData?.tipos_pago)
        ? rawData.tipos_pago
        : [];

  if (arr.length === 0) return TIPOS_PAGO_RESPALDO;

  return arr.map((item, idx) => ({
    id: item.id ?? item.tipo_pago_id ?? idx + 1,
    nombre: String(item.nombre ?? item.tipo ?? item.descripcion ?? "").trim(),
  }));
}

function buscarIdEfectivo(listaTipos) {
  const encontrado = listaTipos.find((tp) =>
    String(tp.nombre || "")
      .toLowerCase()
      .includes("efectivo"),
  );
  if (encontrado) return String(encontrado.id);
  return listaTipos[0] ? String(listaTipos[0].id) : "1";
}

function crearPagoVacio(
  tipoPagoPorDefecto = "1",
  fechaPorDefecto = hoyISO(),
  montoPorDefecto = "",
) {
  return {
    uid: `${Date.now()}-${Math.random()}`,
    tipo_pago_id: String(tipoPagoPorDefecto),
    monto: montoPorDefecto !== "" ? String(montoPorDefecto) : "",
    mostrarObservacion: false,
    observacion: "",
    cheque: {
      numero_cheque: "",
      banco: "",
      fecha_cobro: fechaPorDefecto,
    },
  };
}

function obtenerObservacionEndosoCheque(cheque, pagoAsociado) {
  const obsPago = String(pagoAsociado?.observacion || "").trim();
  const detalleCampo = cheque.observacion_endoso || cheque.endosado_a || "";
  const fechaEndoso = cheque.fecha_endoso || cheque.fecha_resolucion;
  const detalleArmado = detalleCampo
    ? String(detalleCampo).startsWith("Endosado")
      ? String(detalleCampo)
      : `Endosado a: ${detalleCampo}${fechaEndoso ? ` (${formatearFechaCorta(fechaEndoso)})` : ""}`
    : "";

  if (obsPago && detalleArmado && !obsPago.includes(detalleArmado)) {
    return `${detalleArmado} · ${obsPago}`;
  }
  return obsPago || detalleArmado || "";
}

function obtenerInfoDiasCheque(cheque, pagoAsociado) {
  const estado = String(cheque.estado || "pendiente").toLowerCase();
  if (estado === "cobrado") {
    return {
      textoPrincipal: "Depositado / Cobrado",
      urgencia: "ok",
    };
  }
  if (estado === "endosado") {
    const obsFinal = obtenerObservacionEndosoCheque(cheque, pagoAsociado);
    return {
      textoPrincipal: obsFinal ? `Observación: ${obsFinal}` : "Endosado",
      urgencia: "endosado",
    };
  }

  const rawFecha = cheque.fecha_cobro || cheque.fecha_vencimiento;
  const fechaCobro = parseFechaLocal(rawFecha);
  if (!fechaCobro) {
    return {
      textoPrincipal: "Sin fecha de cobro",
      urgencia: "neutral",
    };
  }

  const hoy = parseFechaLocal(hoyISO());
  const msPorDia = 1000 * 60 * 60 * 24;
  const diasHastaCobro = Math.round((fechaCobro - hoy) / msPorDia);

  const fechaVencimiento = new Date(fechaCobro.getTime() + 30 * msPorDia);
  const diasHastaVencimiento = Math.round((fechaVencimiento - hoy) / msPorDia);

  if (diasHastaCobro > 0) {
    return {
      textoPrincipal: `Faltan ${diasHastaCobro} ${diasHastaCobro === 1 ? "día" : "días"} para cobrar (vence en ${diasHastaVencimiento} días)`,
      urgencia: diasHastaCobro <= 3 ? "warn" : "neutral",
    };
  }

  if (diasHastaCobro === 0) {
    return {
      textoPrincipal: `Habilitado hoy para cobrar (vence en ${diasHastaVencimiento} días)`,
      urgencia: "ok",
    };
  }

  if (diasHastaVencimiento > 0) {
    return {
      textoPrincipal: `Habilitado · Vence en ${diasHastaVencimiento} ${diasHastaVencimiento === 1 ? "día" : "días"} (${formatearFechaCorta(fechaVencimiento)})`,
      urgencia: diasHastaVencimiento <= 5 ? "warn" : "ok",
    };
  }

  return {
    textoPrincipal: `Plazo vencido (30 días · venció ${formatearFechaCorta(fechaVencimiento)})`,
    urgencia: "danger",
  };
}

function estiloEstado(estado) {
  const key = String(estado || "pendiente").toLowerCase();
  return ESTADOS_CHEQUE.find((e) => e.key === key) || ESTADOS_CHEQUE[0];
}

function describirTrabajo(tr) {
  const partes = [];
  if (tr.descripcion && String(tr.descripcion).trim()) {
    partes.push(String(tr.descripcion).trim());
  }
  if (tr.campo_nombre) {
    partes.push(`Campo: ${tr.campo_nombre}`);
  }
  if (tr.molino_nombre) {
    partes.push(`Molino: ${tr.molino_nombre}`);
  }
  if (partes.length === 0) {
    partes.push(`Trabajo #${tr.id}`);
  }
  return partes.join(" · ");
}

function repartirMontoEntreTrabajos(montoTotal, trabajosPendientes) {
  let restante = Math.max(0, Math.round(Number(montoTotal || 0)));
  const asignaciones = [];

  for (const tr of trabajosPendientes || []) {
    if (restante <= 0) break;
    const saldoTr = Math.max(0, Math.round(Number(tr.saldoTrabajo || 0)));
    if (saldoTr <= 0) continue;

    const asignado = Math.min(saldoTr, restante);
    if (asignado > 0) {
      asignaciones.push({
        trabajoId: Number(tr.id),
        trabajoTitulo: tr.tituloTrabajo || describirTrabajo(tr),
        montoAsignado: asignado,
      });
      restante -= asignado;
    }
  }

  return asignaciones;
}

const styles = {
  container: {
    padding: "8px 6px",
    width: "100%",
    boxSizing: "border-box",
    fontFamily: "system-ui, -apple-system, sans-serif",
  },
  layoutGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(340px, 1fr))",
    gap: "16px",
    maxWidth: "1200px",
    margin: "0 auto",
    alignItems: "start",
  },
  panel: {
    backgroundColor: "#ffffff",
    border: "1px solid #e2e8f0",
    borderRadius: "12px",
    padding: "16px 18px",
    boxShadow: "0 4px 14px rgba(15, 23, 42, 0.07)",
    boxSizing: "border-box",
  },
  panelHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    gap: "10px",
    marginBottom: "12px",
    paddingBottom: "10px",
    borderBottom: "1px solid #e2e8f0",
  },
  panelTitle: {
    margin: 0,
    fontSize: "1.02rem",
    fontWeight: "800",
    color: "#0f172a",
  },
  deudorRow: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    gap: "10px",
    padding: "10px 12px",
    borderRadius: "9px",
    border: "1px solid #e2e8f0",
    backgroundColor: "#f8fafc",
  },
  deudorClickArea: {
    flex: 1,
    minWidth: 0,
    background: "none",
    border: "none",
    padding: 0,
    textAlign: "left",
    cursor: "pointer",
  },
  btnVerDetalle: {
    padding: "6px 10px",
    backgroundColor: "#dcfce7",
    color: "#166534",
    border: "1px solid #86efac",
    borderRadius: "7px",
    cursor: "pointer",
    fontWeight: "800",
    fontSize: "0.75rem",
    whiteSpace: "nowrap",
  },
  deudorResumenBox: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    gap: "10px",
    padding: "10px 12px",
    borderRadius: "9px",
    border: "1.5px solid #86efac",
    backgroundColor: "#f0fdf4",
  },
  btnVolverChico: {
    padding: "4px 9px",
    backgroundColor: "#f1f5f9",
    color: "#334155",
    border: "1px solid #cbd5e1",
    borderRadius: "6px",
    cursor: "pointer",
    fontWeight: "700",
    fontSize: "0.76rem",
    whiteSpace: "nowrap",
  },
  modoSelectorBox: {
    border: "1px solid #bbf7d0",
    borderRadius: "10px",
    padding: "14px",
    backgroundColor: "#f0fdf4",
    marginTop: "12px",
  },
  btnModoPrimario: {
    flex: 1,
    minWidth: "150px",
    padding: "11px 14px",
    background: "linear-gradient(135deg, #2e6f40 0%, #166534 100%)",
    color: "#ffffff",
    border: "none",
    borderRadius: "8px",
    cursor: "pointer",
    fontSize: "0.88rem",
    fontWeight: "800",
    boxShadow: "0 4px 12px rgba(22, 101, 52, 0.22)",
  },
  btnModoSecundarioVerde: {
    flex: 1,
    minWidth: "150px",
    padding: "11px 14px",
    backgroundColor: "#ffffff",
    color: "#166534",
    border: "1.5px solid #22c55e",
    borderRadius: "8px",
    cursor: "pointer",
    fontSize: "0.88rem",
    fontWeight: "800",
  },
  section: {
    border: "1px solid #e2e8f0",
    borderRadius: "10px",
    padding: "13px",
    backgroundColor: "#f8fafc",
    marginTop: "12px",
  },
  colHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    gap: "8px",
    marginBottom: "10px",
    flexWrap: "wrap",
  },
  sectionTitle: {
    margin: 0,
    fontSize: "0.94rem",
    fontWeight: "800",
    color: "#0f172a",
  },
  label: {
    display: "block",
    fontSize: "0.82rem",
    fontWeight: "700",
    color: "#334155",
    marginBottom: "4px",
  },
  input: {
    padding: "8px 10px",
    borderRadius: "8px",
    border: "1px solid #cbd5e1",
    fontSize: "0.9rem",
    backgroundColor: "#ffffff",
    color: "#0f172a",
    boxSizing: "border-box",
    width: "100%",
  },
  select: {
    padding: "8px 10px",
    borderRadius: "8px",
    border: "1px solid #cbd5e1",
    fontSize: "0.9rem",
    backgroundColor: "#ffffff",
    color: "#0f172a",
    boxSizing: "border-box",
    width: "100%",
  },
  btnAgregarMetodo: {
    padding: "6px 10px",
    backgroundColor: "#15803d",
    color: "#ffffff",
    border: "none",
    borderRadius: "7px",
    cursor: "pointer",
    fontWeight: "700",
    fontSize: "0.78rem",
    whiteSpace: "nowrap",
  },
  btnObsChico: (activa) => ({
    padding: "4px 8px",
    backgroundColor: activa ? "#dcfce7" : "#f0fdf4",
    color: "#166534",
    border: "1px solid #86efac",
    borderRadius: "6px",
    cursor: "pointer",
    fontWeight: "700",
    fontSize: "0.73rem",
    whiteSpace: "nowrap",
  }),
  btnQuitarPago: {
    padding: "5px 9px",
    backgroundColor: "#fee2e2",
    color: "#991b1b",
    border: "1px solid #fca5a5",
    borderRadius: "7px",
    cursor: "pointer",
    fontWeight: "700",
    fontSize: "0.78rem",
  },
  btnSuccess: {
    padding: "10px 18px",
    background: "linear-gradient(135deg, #2e6f40 0%, #1d4d2b 100%)",
    color: "#ffffff",
    border: "none",
    borderRadius: "8px",
    cursor: "pointer",
    fontSize: "0.92rem",
    fontWeight: "700",
    boxShadow: "0 4px 12px rgba(46, 111, 64, 0.25)",
  },
  btnSecondary: {
    padding: "9px 15px",
    backgroundColor: "#64748b",
    color: "#ffffff",
    border: "none",
    borderRadius: "8px",
    cursor: "pointer",
    fontWeight: "700",
    fontSize: "0.86rem",
  },
  btnDepositar: (ocupado) => ({
    padding: "5px 10px",
    borderRadius: "7px",
    border: "none",
    backgroundColor: "#15803d",
    color: "#ffffff",
    fontWeight: "800",
    fontSize: "0.75rem",
    cursor: ocupado ? "not-allowed" : "pointer",
    opacity: ocupado ? 0.65 : 1,
    whiteSpace: "nowrap",
  }),
  btnEndosar: (ocupado) => ({
    padding: "5px 10px",
    borderRadius: "7px",
    border: "1px solid #86efac",
    backgroundColor: "#dcfce7",
    color: "#14532d",
    fontWeight: "800",
    fontSize: "0.75rem",
    cursor: ocupado ? "not-allowed" : "pointer",
    opacity: ocupado ? 0.65 : 1,
    whiteSpace: "nowrap",
  }),
  alertaError: {
    backgroundColor: "#fef2f2",
    border: "1px solid #fca5a5",
    color: "#991b1b",
    padding: "10px 12px",
    borderRadius: "8px",
    fontSize: "0.85rem",
    fontWeight: "600",
    marginBottom: "10px",
  },
  modalOverlay: {
    position: "fixed",
    inset: 0,
    width: "100vw",
    height: "100vh",
    padding: "20px",
    backgroundColor: "rgba(10, 15, 28, 0.72)",
    display: "flex",
    justifyContent: "center",
    alignItems: "center",
    zIndex: 2500,
    boxSizing: "border-box",
  },
  modalCard: {
    backgroundColor: "#ffffff",
    color: "#0f172a",
    padding: "22px 26px",
    borderRadius: "14px",
    maxWidth: "560px",
    width: "92vw",
    maxHeight: "90vh",
    overflowY: "auto",
    boxShadow: "0 24px 48px -12px rgba(0, 0, 0, 0.4)",
    position: "relative",
    boxSizing: "border-box",
  },
  btnCloseX: {
    position: "absolute",
    top: "14px",
    right: "16px",
    background: "#f1f5f9",
    border: "1px solid #cbd5e1",
    borderRadius: "8px",
    width: "32px",
    height: "32px",
    fontSize: "1rem",
    fontWeight: "700",
    color: "#334155",
    cursor: "pointer",
  },
  ficheroContenedor: {
    background: "linear-gradient(180deg, #f0fdf4 0%, #dcfce7 100%)",
    border: "2px solid #bbf7d0",
    borderRadius: "12px",
    padding: "14px",
    boxShadow: "inset 0 2px 6px rgba(20, 83, 45, 0.08)",
  },
  chequeFicha: (activa, levantada) => ({
    position: "relative",
    width: "100%",
    textAlign: "left",
    backgroundColor: "#fffdf7",
    borderTop: activa ? "2px solid #14532d" : "1px solid #cbd5e1",
    borderRight: activa ? "2px solid #14532d" : "1px solid #cbd5e1",
    borderBottom: activa ? "2px solid #14532d" : "1px solid #cbd5e1",
    borderLeft: activa ? "6px solid #15803d" : "6px solid #4ade80",
    borderRadius: "10px",
    padding: "10px 13px",
    cursor: "pointer",
    boxSizing: "border-box",
    transform: levantada
      ? "translateY(-6px) translateX(4px) scale(1.015)"
      : "translateY(0) translateX(0) scale(1)",
    boxShadow: levantada
      ? "0 14px 24px -6px rgba(20, 83, 45, 0.24)"
      : "0 3px 8px rgba(15, 23, 42, 0.08)",
    transition:
      "transform 0.2s cubic-bezier(0.22, 1, 0.36, 1), box-shadow 0.2s ease, border-color 0.15s ease",
  }),
  toastContainer: {
    position: "fixed",
    top: "20px",
    right: "20px",
    zIndex: 9999,
    display: "flex",
    flexDirection: "column",
    gap: "10px",
    maxWidth: "420px",
    width: "calc(100vw - 40px)",
    pointerEvents: "none",
  },
  toastCard: (tipo) => ({
    pointerEvents: "auto",
    display: "flex",
    alignItems: "center",
    gap: "12px",
    padding: "13px 16px",
    borderRadius: "12px",
    backgroundColor: "#ffffff",
    color: "#0f172a",
    borderTop: `1px solid ${tipo === "error" ? "#fecaca" : "#bbf7d0"}`,
    borderRight: `1px solid ${tipo === "error" ? "#fecaca" : "#bbf7d0"}`,
    borderBottom: `1px solid ${tipo === "error" ? "#fecaca" : "#bbf7d0"}`,
    borderLeft: `6px solid ${tipo === "error" ? "#dc2626" : "#16a34a"}`,
    boxShadow: "0 14px 30px -6px rgba(15, 23, 42, 0.22)",
  }),
  toastBadge: (tipo) => ({
    width: "28px",
    height: "28px",
    borderRadius: "999px",
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
    fontWeight: "800",
    fontSize: "0.95rem",
    backgroundColor: tipo === "error" ? "#fee2e2" : "#dcfce7",
    color: tipo === "error" ? "#dc2626" : "#15803d",
  }),
};

export default function PagosCheques({ onActualizado }) {
  const [clientes, setClientes] = useState([]);
  const [trabajos, setTrabajos] = useState([]);
  const [pagos, setPagos] = useState([]);
  const [cheques, setCheques] = useState([]);
  const [tiposPago, setTiposPago] = useState(TIPOS_PAGO_RESPALDO);

  const hoyMin = useMemo(() => hoyISO(), []);

  const [clienteDeudorId, setClienteDeudorId] = useState("");
  const [modoCobro, setModoCobro] = useState(null);
  const [trabajoSeleccionadoId, setTrabajoSeleccionadoId] = useState("");
  const [fechaPago, setFechaPago] = useState(() => hoyISO());
  const [pagosLista, setPagosLista] = useState(() => [
    crearPagoVacio(buscarIdEfectivo(TIPOS_PAGO_RESPALDO), hoyISO(), ""),
  ]);
  const [errorPago, setErrorPago] = useState("");
  const [guardandoPago, setGuardandoPago] = useState(false);
  const [confirmacionPago, setConfirmacionPago] = useState(null);

  const [detalleClienteId, setDetalleClienteId] = useState(null);

  const [filtroEstadoCheque, setFiltroEstadoCheque] = useState("pendiente");
  const [chequeSeleccionadoId, setChequeSeleccionadoId] = useState(null);
  const [chequeHoverId, setChequeHoverId] = useState(null);
  const [accionChequeId, setAccionChequeId] = useState(null);

  const [modalEndosoCheque, setModalEndosoCheque] = useState(null);
  const [endosoDestinatario, setEndosoDestinatario] = useState("");
  const [endosoFecha, setEndosoFecha] = useState(() => hoyISO());
  const [errorEndoso, setErrorEndoso] = useState("");

  const [toasts, setToasts] = useState([]);

  const mostrarAviso = useCallback((titulo, mensaje, tipo = "success") => {
    const id = `${Date.now()}-${Math.random()}`;
    setToasts((prev) => [...prev, { id, titulo, mensaje, tipo }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3600);
  }, []);

  useEffect(() => {
    let cancelado = false;

    async function inicializar() {
      try {
        const [resCli, resTra, resPag, resCheq, resTipos] = await Promise.all([
          api.get("/clientes").catch(() => null),
          api.get("/trabajos").catch(() => null),
          api.get("/pagos").catch(() => null),
          api.get("/cheques").catch(() => null),
          api.get("/tipos_pago").catch(() => null),
        ]);
        if (cancelado) return;

        if (Array.isArray(resCli?.data)) setClientes(resCli.data);
        if (Array.isArray(resTra?.data)) setTrabajos(resTra.data);
        if (Array.isArray(resPag?.data)) setPagos(resPag.data);
        if (Array.isArray(resCheq?.data)) setCheques(resCheq.data);

        if (resTipos?.data) {
          const listaTipos = normalizarTiposPago(resTipos.data);
          setTiposPago(listaTipos);

          const idEfectivo = buscarIdEfectivo(listaTipos);
          setPagosLista((prev) =>
            prev.map((p, idx) => {
              const existe = listaTipos.some(
                (tp) => String(tp.id) === String(p.tipo_pago_id),
              );
              if (existe) return p;
              return {
                ...p,
                tipo_pago_id: idx === 0 ? idEfectivo : String(listaTipos[0].id),
              };
            }),
          );
        }
      } catch (err) {
        if (cancelado) return;
        console.error("Error cargando PagosCheques:", err);
        mostrarAviso(
          "Error de conexión",
          "No se pudieron cargar los datos de pagos y cheques.",
          "error",
        );
      }
    }

    inicializar();

    return () => {
      cancelado = true;
    };
  }, [mostrarAviso]);

  const clientesConPendiente = useMemo(() => {
    if (clientes.length === 0) return [];

    const pagosDirectosPorTrabajo = new Map();
    const pagosSinTrabajoPorCliente = new Map();

    for (const pg of pagos) {
      const monto = Number(pg.monto || 0);
      if (pg.trabajo_id != null && Number(pg.trabajo_id) > 0) {
        const tid = Number(pg.trabajo_id);
        pagosDirectosPorTrabajo.set(
          tid,
          (pagosDirectosPorTrabajo.get(tid) || 0) + monto,
        );
      } else {
        const cid = Number(pg.cliente_id);
        pagosSinTrabajoPorCliente.set(
          cid,
          (pagosSinTrabajoPorCliente.get(cid) || 0) + monto,
        );
      }
    }

    const trabajosPorCliente = new Map();
    for (const tr of trabajos) {
      const cid = Number(tr.cliente_id);
      if (!trabajosPorCliente.has(cid)) trabajosPorCliente.set(cid, []);
      trabajosPorCliente.get(cid).push(tr);
    }

    return clientes
      .map((cli) => {
        const cid = Number(cli.id);
        const listaTrabajosCli = trabajosPorCliente.get(cid) || [];

        let restanteGeneral = Math.round(
          pagosSinTrabajoPorCliente.get(cid) || 0,
        );

        const trabajosDetalle = listaTrabajosCli.map((tr) => {
          const montoTrabajo = Math.round(Number(tr.monto || 0));
          const pagadoDirecto = Math.round(
            pagosDirectosPorTrabajo.get(Number(tr.id)) || 0,
          );
          const saldoAntesGeneral = Math.max(0, montoTrabajo - pagadoDirecto);

          let aplicadoGeneral = 0;
          if (restanteGeneral > 0 && saldoAntesGeneral > 0) {
            aplicadoGeneral = Math.min(saldoAntesGeneral, restanteGeneral);
            restanteGeneral -= aplicadoGeneral;
          }

          const pagadoTotalTrabajo = pagadoDirecto + aplicadoGeneral;
          const saldoTrabajo = Math.max(0, montoTrabajo - pagadoTotalTrabajo);

          return {
            ...tr,
            montoTrabajo,
            pagadoTrabajo: pagadoTotalTrabajo,
            saldoTrabajo,
            tituloTrabajo: describirTrabajo(tr),
          };
        });

        const trabajosPendientes = trabajosDetalle.filter(
          (td) => td.saldoTrabajo > 0,
        );
        const totalTra = trabajosDetalle.reduce(
          (acc, td) => acc + td.montoTrabajo,
          0,
        );
        const totalPag = trabajosDetalle.reduce(
          (acc, td) => acc + td.pagadoTrabajo,
          0,
        );
        const pendiente = Math.max(0, totalTra - totalPag);

        return {
          ...cli,
          totalTrabajos: totalTra,
          totalPagado: totalPag,
          saldoPendiente: pendiente,
          trabajosDetalle,
          trabajosPendientes,
        };
      })
      .filter((c) => c.saldoPendiente > 0)
      .sort((a, b) => b.saldoPendiente - a.saldoPendiente);
  }, [clientes, trabajos, pagos]);

  const clienteDeudorSeleccionado = useMemo(
    () =>
      clientesConPendiente.find(
        (c) => Number(c.id) === Number(clienteDeudorId),
      ) || null,
    [clientesConPendiente, clienteDeudorId],
  );

  const clienteDetalleModal = useMemo(
    () =>
      clientesConPendiente.find(
        (c) => Number(c.id) === Number(detalleClienteId),
      ) || null,
    [clientesConPendiente, detalleClienteId],
  );

  const tieneUnSoloTrabajoPendiente =
    (clienteDeudorSeleccionado?.trabajosPendientes?.length || 0) === 1;

  const trabajoElegidoParcial = useMemo(() => {
    if (!clienteDeudorSeleccionado) return null;
    if (tieneUnSoloTrabajoPendiente) {
      return clienteDeudorSeleccionado.trabajosPendientes[0];
    }
    return (
      clienteDeudorSeleccionado.trabajosPendientes.find(
        (t) => Number(t.id) === Number(trabajoSeleccionadoId),
      ) || null
    );
  }, [
    clienteDeudorSeleccionado,
    tieneUnSoloTrabajoPendiente,
    trabajoSeleccionadoId,
  ]);

  const topeMontoPermitido = useMemo(() => {
    if (!clienteDeudorSeleccionado) return 0;
    if (tieneUnSoloTrabajoPendiente && trabajoElegidoParcial) {
      return trabajoElegidoParcial.saldoTrabajo;
    }
    if (modoCobro === "parcial") {
      return trabajoElegidoParcial ? trabajoElegidoParcial.saldoTrabajo : 0;
    }
    return clienteDeudorSeleccionado.saldoPendiente;
  }, [
    clienteDeudorSeleccionado,
    tieneUnSoloTrabajoPendiente,
    trabajoElegidoParcial,
    modoCobro,
  ]);

  const esTipoCheque = useCallback(
    (tipoId) => {
      const encontrado = tiposPago.find(
        (tp) => String(tp.id) === String(tipoId),
      );
      return String(encontrado?.nombre || "")
        .toLowerCase()
        .includes("cheque");
    },
    [tiposPago],
  );

  const sumaPagos = useMemo(
    () =>
      Math.round(pagosLista.reduce((acc, p) => acc + Number(p.monto || 0), 0)),
    [pagosLista],
  );

  const configurarClienteParaCobro = useCallback(
    (cliObj) => {
      if (!cliObj) return;
      const idEfectivo = buscarIdEfectivo(tiposPago);
      const fechaHoy = hoyISO();
      setClienteDeudorId(String(cliObj.id));
      setErrorPago("");
      setFechaPago(fechaHoy);

      if (cliObj.trabajosPendientes.length === 1) {
        const unico = cliObj.trabajosPendientes[0];
        setModoCobro("parcial");
        setTrabajoSeleccionadoId(String(unico.id));
        setPagosLista([
          crearPagoVacio(idEfectivo, fechaHoy, unico.saldoTrabajo),
        ]);
      } else {
        setModoCobro(null);
        setTrabajoSeleccionadoId("");
        setPagosLista([crearPagoVacio(idEfectivo, fechaHoy, "")]);
      }
    },
    [tiposPago],
  );

  const handleSeleccionarCliente = (cliId) => {
    const cliObj = clientesConPendiente.find(
      (c) => Number(c.id) === Number(cliId),
    );
    configurarClienteParaCobro(cliObj);
  };

  const handleVolverAListaClientes = () => {
    setClienteDeudorId("");
    setModoCobro(null);
    setTrabajoSeleccionadoId("");
    setErrorPago("");
    setPagosLista([crearPagoVacio(buscarIdEfectivo(tiposPago), hoyISO(), "")]);
  };

  const handleElegirCobrarTotal = () => {
    if (!clienteDeudorSeleccionado) return;
    const idEfectivo = buscarIdEfectivo(tiposPago);
    setModoCobro("total");
    setTrabajoSeleccionadoId("");
    setErrorPago("");
    setPagosLista([
      crearPagoVacio(
        idEfectivo,
        fechaPago || hoyISO(),
        clienteDeudorSeleccionado.saldoPendiente,
      ),
    ]);
  };

  const handleElegirCobrarUnaParte = () => {
    if (!clienteDeudorSeleccionado) return;
    const idEfectivo = buscarIdEfectivo(tiposPago);
    const primerTrabajo = clienteDeudorSeleccionado.trabajosPendientes[0];
    setModoCobro("parcial");
    setTrabajoSeleccionadoId(primerTrabajo ? String(primerTrabajo.id) : "");
    setErrorPago("");
    setPagosLista([
      crearPagoVacio(
        idEfectivo,
        fechaPago || hoyISO(),
        primerTrabajo ? primerTrabajo.saldoTrabajo : "",
      ),
    ]);
  };

  const handleCambiarTrabajoParcial = (nuevoTrabajoId) => {
    setTrabajoSeleccionadoId(String(nuevoTrabajoId));
    setErrorPago("");
    const trObj = clienteDeudorSeleccionado?.trabajosPendientes?.find(
      (t) => Number(t.id) === Number(nuevoTrabajoId),
    );
    const idEfectivo = buscarIdEfectivo(tiposPago);
    setPagosLista([
      crearPagoVacio(
        idEfectivo,
        fechaPago || hoyISO(),
        trObj ? trObj.saldoTrabajo : "",
      ),
    ]);
  };

  const agregarMetodoPago = () => {
    if (modoCobro === "total") return;
    const idEfectivo = buscarIdEfectivo(tiposPago);
    const restante = Math.max(0, topeMontoPermitido - sumaPagos);
    setPagosLista((prev) => [
      ...prev,
      crearPagoVacio(
        idEfectivo,
        fechaPago || hoyISO(),
        restante > 0 ? restante : "",
      ),
    ]);
  };

  const quitarLineaPago = (uid) => {
    setPagosLista((prev) =>
      prev.length <= 1 ? prev : prev.filter((p) => p.uid !== uid),
    );
  };

  const actualizarPago = (uid, cambios) => {
    setPagosLista((prev) =>
      prev.map((p) => (p.uid === uid ? { ...p, ...cambios } : p)),
    );
  };

  const actualizarChequePago = (uid, cambiosCheque) => {
    const cambiosAjustados = { ...cambiosCheque };
    if (cambiosAjustados.fecha_cobro !== undefined) {
      const fechaHoy = hoyISO();
      const limpia = String(cambiosAjustados.fecha_cobro || "").slice(0, 10);
      if (limpia && limpia < fechaHoy) {
        cambiosAjustados.fecha_cobro = fechaHoy;
      }
    }
    setPagosLista((prev) =>
      prev.map((p) =>
        p.uid === uid
          ? { ...p, cheque: { ...p.cheque, ...cambiosAjustados } }
          : p,
      ),
    );
  };

  const validarPago = () => {
    const fechaHoy = hoyISO();
    if (!clienteDeudorSeleccionado) {
      return "Seleccioná un cliente de la lista con saldo pendiente.";
    }
    if (!tieneUnSoloTrabajoPendiente && !modoCobro) {
      return "Elegí si vas a cobrar el total o una parte.";
    }
    if (modoCobro === "parcial" && !trabajoElegidoParcial) {
      return "Seleccioná el trabajo a cobrar.";
    }
    if (!fechaPago) {
      return "Indicá la fecha del pago.";
    }
    if (!Array.isArray(pagosLista) || pagosLista.length === 0) {
      return "Agregá al menos un método de pago.";
    }

    for (let i = 0; i < pagosLista.length; i++) {
      const p = pagosLista[i];
      const tipoNum = Number(p.tipo_pago_id);
      if (!p.tipo_pago_id || Number.isNaN(tipoNum) || tipoNum <= 0) {
        return `Seleccioná un método de pago válido en el pago #${i + 1}.`;
      }
      const montoLinea = Math.round(Number(p.monto || 0));
      if (Number.isNaN(montoLinea) || montoLinea <= 0) {
        return `Ingresá un monto mayor a 0 en el pago #${i + 1}.`;
      }

      if (esTipoCheque(p.tipo_pago_id)) {
        if (!p.cheque.numero_cheque.trim() || !p.cheque.banco.trim()) {
          return `Completá número de cheque y banco en el pago #${i + 1}.`;
        }
        const fechaCobroLimpia = String(p.cheque.fecha_cobro || "").slice(
          0,
          10,
        );
        if (!fechaCobroLimpia) {
          return `Indicá la fecha de cobro del cheque en el pago #${i + 1}.`;
        }
        if (fechaCobroLimpia < fechaHoy) {
          return `La fecha de cobro del cheque en el pago #${i + 1} no puede ser anterior a hoy.`;
        }
      }
    }

    if (modoCobro === "parcial" && trabajoElegidoParcial) {
      if (sumaPagos > trabajoElegidoParcial.saldoTrabajo) {
        return `El monto (${formatearMoneda(sumaPagos)}) supera el saldo pendiente del trabajo (${formatearMoneda(trabajoElegidoParcial.saldoTrabajo)}).`;
      }
    }

    if (sumaPagos > clienteDeudorSeleccionado.saldoPendiente) {
      return `El pago (${formatearMoneda(sumaPagos)}) supera el saldo pendiente del cliente (${formatearMoneda(clienteDeudorSeleccionado.saldoPendiente)}).`;
    }

    return "";
  };

  const ejecutarRegistroPagoConfirmado = async (datosConfirmados) => {
    const {
      clienteIdNum,
      modoCobroValor,
      trabajoIdNum,
      trabajosPendientesBase,
      clienteNombre,
      fechaPagoValor,
      pagosACargar,
      montoTotalRegistrado,
    } = datosConfirmados;

    setGuardandoPago(true);
    try {
      const saldosRestantesMap = new Map(
        (trabajosPendientesBase || []).map((tr) => [
          Number(tr.id),
          Math.max(0, Math.round(Number(tr.saldoTrabajo || 0))),
        ]),
      );

      for (const p of pagosACargar) {
        const montoLinea = Math.round(Number(p.monto));
        const tipoNum = Number(p.tipo_pago_id);
        const obsTexto = p.observacion.trim() || null;

        let asignacionesLinea = [];

        if (modoCobroValor === "parcial" && trabajoIdNum != null) {
          asignacionesLinea = [
            {
              trabajoId: Number(trabajoIdNum),
              montoAsignado: montoLinea,
            },
          ];
        } else {
          let restanteLinea = montoLinea;
          for (const tr of trabajosPendientesBase || []) {
            if (restanteLinea <= 0) break;
            const tid = Number(tr.id);
            const saldoDisp = saldosRestantesMap.get(tid) || 0;
            if (saldoDisp <= 0) continue;

            const asignar = Math.min(saldoDisp, restanteLinea);
            if (asignar > 0) {
              asignacionesLinea.push({
                trabajoId: tid,
                montoAsignado: asignar,
              });
              saldosRestantesMap.set(tid, saldoDisp - asignar);
              restanteLinea -= asignar;
            }
          }

          if (restanteLinea > 0) {
            asignacionesLinea.push({
              trabajoId: null,
              montoAsignado: restanteLinea,
            });
          }
        }

        let primerPagoIdCreado = null;

        for (const asig of asignacionesLinea) {
          const resPago = await api.post("/pagos", {
            cliente_id: clienteIdNum,
            trabajo_id: asig.trabajoId,
            tipo_pago_id: tipoNum,
            fecha: fechaPagoValor,
            monto: asig.montoAsignado,
            observacion: obsTexto,
          });

          if (!primerPagoIdCreado && resPago.data?.id) {
            primerPagoIdCreado = resPago.data.id;
          }
        }

        if (esTipoCheque(p.tipo_pago_id)) {
          await api.post("/cheques", {
            pago_id: primerPagoIdCreado || null,
            cliente_id: clienteIdNum,
            numero_cheque: p.cheque.numero_cheque.trim(),
            banco: p.cheque.banco.trim(),
            monto: montoLinea,
            fecha_cobro: p.cheque.fecha_cobro || hoyISO(),
            fecha_vencimiento: p.cheque.fecha_cobro || hoyISO(),
            estado: "pendiente",
          });
        }
      }

      const [resCli, resTra, resPag, resCheq] = await Promise.all([
        api.get("/clientes").catch(() => null),
        api.get("/trabajos").catch(() => null),
        api.get("/pagos").catch(() => null),
        api.get("/cheques").catch(() => null),
      ]);

      const listaCliActual = Array.isArray(resCli?.data)
        ? resCli.data
        : clientes;
      const listaTraActual = Array.isArray(resTra?.data)
        ? resTra.data
        : trabajos;
      const listaPagActual = Array.isArray(resPag?.data) ? resPag.data : pagos;

      if (Array.isArray(resCli?.data)) setClientes(resCli.data);
      if (Array.isArray(resTra?.data)) setTrabajos(resTra.data);
      if (Array.isArray(resPag?.data)) setPagos(resPag.data);
      if (Array.isArray(resCheq?.data)) setCheques(resCheq.data);

      const pagosDirectos = new Map();
      const pagosGenerales = new Map();
      for (const pg of listaPagActual) {
        const m = Number(pg.monto || 0);
        if (pg.trabajo_id != null && Number(pg.trabajo_id) > 0) {
          const tid = Number(pg.trabajo_id);
          pagosDirectos.set(tid, (pagosDirectos.get(tid) || 0) + m);
        } else {
          const cid = Number(pg.cliente_id);
          pagosGenerales.set(cid, (pagosGenerales.get(cid) || 0) + m);
        }
      }

      const cliActualObj = listaCliActual.find(
        (c) => Number(c.id) === Number(clienteIdNum),
      );
      const trabajosCliActual = listaTraActual.filter(
        (t) => Number(t.cliente_id) === Number(clienteIdNum),
      );

      let restGen = Math.round(pagosGenerales.get(Number(clienteIdNum)) || 0);
      const pendientesActuales = trabajosCliActual
        .map((tr) => {
          const montoTr = Math.round(Number(tr.monto || 0));
          const pagDir = Math.round(pagosDirectos.get(Number(tr.id)) || 0);
          const saldoAntes = Math.max(0, montoTr - pagDir);
          let aplGen = 0;
          if (restGen > 0 && saldoAntes > 0) {
            aplGen = Math.min(saldoAntes, restGen);
            restGen -= aplGen;
          }
          const saldoTr = Math.max(0, montoTr - (pagDir + aplGen));
          return {
            ...tr,
            saldoTrabajo: saldoTr,
            tituloTrabajo: describirTrabajo(tr),
          };
        })
        .filter((td) => td.saldoTrabajo > 0);

      const saldoRestanteReal = pendientesActuales.reduce(
        (acc, td) => acc + td.saldoTrabajo,
        0,
      );

      if (saldoRestanteReal > 0 && cliActualObj) {
        const idEfectivo = buscarIdEfectivo(tiposPago);
        setModoCobro("parcial");
        const siguiente = pendientesActuales[0] || null;
        setTrabajoSeleccionadoId(siguiente ? String(siguiente.id) : "");
        setPagosLista([
          crearPagoVacio(
            idEfectivo,
            fechaPagoValor,
            siguiente ? siguiente.saldoTrabajo : "",
          ),
        ]);
      } else {
        setClienteDeudorId("");
        setModoCobro(null);
        setTrabajoSeleccionadoId("");
        setPagosLista([
          crearPagoVacio(buscarIdEfectivo(tiposPago), fechaPagoValor, ""),
        ]);
      }

      mostrarAviso(
        "Pago registrado",
        `Se registraron ${formatearMoneda(montoTotalRegistrado)} para ${clienteNombre}.`,
      );

      if (onActualizado) {
        onActualizado();
      }
    } catch (err) {
      console.error("Error registrando pago:", err);
      const msg = err.response?.data?.error || "No se pudo registrar el pago.";
      setErrorPago(msg);
      mostrarAviso("Error al registrar pago", msg, "error");
    } finally {
      setGuardandoPago(false);
    }
  };

  const handleRegistrarPago = async (e) => {
    e.preventDefault();
    setErrorPago("");

    const msgError = validarPago();
    if (msgError) {
      setErrorPago(msgError);
      mostrarAviso("Revisá el pago", msgError, "error");
      return;
    }

    const detallePagos = pagosLista.map((p) => {
      const tipoObj = tiposPago.find(
        (tp) => String(tp.id) === String(p.tipo_pago_id),
      );
      const esCheque = esTipoCheque(p.tipo_pago_id);
      return {
        tipoNombre: tipoObj?.nombre || `Tipo #${p.tipo_pago_id}`,
        monto: Math.round(Number(p.monto || 0)),
        observacion: p.observacion.trim(),
        esCheque,
        cheque: esCheque
          ? {
              numero_cheque: p.cheque.numero_cheque.trim(),
              banco: p.cheque.banco.trim(),
              fecha_cobro: p.cheque.fecha_cobro || hoyISO(),
            }
          : null,
      };
    });

    const trabajoIdAEnviar =
      modoCobro === "parcial" && trabajoElegidoParcial
        ? Number(trabajoElegidoParcial.id)
        : null;

    const repartoPrevio =
      modoCobro === "parcial" && trabajoElegidoParcial
        ? [
            {
              trabajoId: Number(trabajoElegidoParcial.id),
              trabajoTitulo: `${formatearFechaCorta(trabajoElegidoParcial.fecha)} · ${trabajoElegidoParcial.tituloTrabajo}`,
              montoAsignado: sumaPagos,
            },
          ]
        : repartirMontoEntreTrabajos(
            sumaPagos,
            clienteDeudorSeleccionado.trabajosPendientes,
          );

    const trabajoEtiqueta =
      modoCobro === "parcial" && trabajoElegidoParcial
        ? `${formatearFechaCorta(trabajoElegidoParcial.fecha)} · ${trabajoElegidoParcial.tituloTrabajo}`
        : repartoPrevio.length > 1
          ? `Repartido entre ${repartoPrevio.length} trabajos pendientes`
          : "Total pendiente del cliente";

    setConfirmacionPago({
      clienteIdNum: Number(clienteDeudorSeleccionado.id),
      modoCobroValor: modoCobro,
      trabajoIdNum: trabajoIdAEnviar,
      trabajosPendientesBase: clienteDeudorSeleccionado.trabajosPendientes,
      repartoPrevio,
      trabajoEtiqueta,
      clienteNombre: clienteDeudorSeleccionado.nombre,
      saldoAnterior: clienteDeudorSeleccionado.saldoPendiente,
      saldoRestante: clienteDeudorSeleccionado.saldoPendiente - sumaPagos,
      fechaPagoValor: fechaPago,
      montoTotalRegistrado: sumaPagos,
      detallePagos,
      pagosACargar: pagosLista,
    });
  };

  const actualizarEstadoChequeEnBackend = async (chequeObj, nuevoEstado) => {
    const fechaVencLimpia = chequeObj.fecha_vencimiento
      ? String(chequeObj.fecha_vencimiento).slice(0, 10)
      : chequeObj.fecha_cobro
        ? String(chequeObj.fecha_cobro).slice(0, 10)
        : hoyISO();

    await api.put(`/cheques/${chequeObj.id}`, {
      pago_id: chequeObj.pago_id ?? null,
      cliente_id: chequeObj.cliente_id,
      numero_cheque: chequeObj.numero_cheque,
      banco: chequeObj.banco,
      monto: chequeObj.monto,
      fecha_vencimiento: fechaVencLimpia,
      fecha_resolucion: nuevoEstado === "cobrado" ? hoyISO() : null,
      estado: nuevoEstado,
    });
  };

  const handleDepositarCheque = async (e, chequeObj) => {
    e.stopPropagation();
    if (!chequeObj?.id) return;

    setAccionChequeId(chequeObj.id);
    try {
      const fechaHoy = hoyISO();
      await actualizarEstadoChequeEnBackend(chequeObj, "cobrado");

      setCheques((prev) =>
        prev.map((c) =>
          Number(c.id) === Number(chequeObj.id)
            ? { ...c, estado: "cobrado", fecha_resolucion: fechaHoy }
            : c,
        ),
      );
      setChequeSeleccionadoId((prev) =>
        Number(prev) === Number(chequeObj.id) ? null : prev,
      );

      mostrarAviso(
        "Cheque cobrado",
        `Cheque N° ${chequeObj.numero_cheque} (${chequeObj.banco}) depositado y cobrado.`,
      );

      if (onActualizado) {
        onActualizado();
      }
    } catch (err) {
      console.error("Error depositando cheque:", err);
      const msg =
        err.response?.data?.error ||
        "No se pudo marcar el cheque como cobrado.";
      mostrarAviso("Error al depositar", msg, "error");
    } finally {
      setAccionChequeId(null);
    }
  };

  const abrirModalEndoso = (e, chequeObj) => {
    e.stopPropagation();
    setErrorEndoso("");
    setEndosoDestinatario(chequeObj.endosado_a || "");
    setEndosoFecha(hoyISO());
    setModalEndosoCheque(chequeObj);
  };

  const handleConfirmarEndoso = async (e) => {
    e.preventDefault();
    if (!modalEndosoCheque?.id) return;

    const chequeObj = modalEndosoCheque;
    const destinatarioLimpio = endosoDestinatario.trim();
    const fechaLimpia = endosoFecha || hoyISO();

    if (!destinatarioLimpio) {
      setErrorEndoso(
        "Indicá a quién o por qué concepto se entrega el cheque endosado.",
      );
      return;
    }

    setErrorEndoso("");
    setAccionChequeId(chequeObj.id);
    try {
      await actualizarEstadoChequeEnBackend(chequeObj, "endosado");

      const textoEndoso = `Endosado a: ${destinatarioLimpio} (${formatearFechaCorta(fechaLimpia)})`;

      if (chequeObj.pago_id) {
        const pagoRelacionado = pagos.find(
          (p) => Number(p.id) === Number(chequeObj.pago_id),
        );
        if (pagoRelacionado) {
          const obsAnterior = String(pagoRelacionado.observacion || "").trim();
          const yaRegistrado = obsAnterior.includes(textoEndoso);
          const nuevaObservacion = yaRegistrado
            ? obsAnterior
            : obsAnterior
              ? `${textoEndoso} · ${obsAnterior}`
              : textoEndoso;

          await api.put(`/pagos/${pagoRelacionado.id}`, {
            cliente_id: pagoRelacionado.cliente_id,
            trabajo_id: pagoRelacionado.trabajo_id ?? null,
            tipo_pago_id: pagoRelacionado.tipo_pago_id,
            fecha: String(pagoRelacionado.fecha || "").slice(0, 10),
            monto: pagoRelacionado.monto,
            observacion: nuevaObservacion,
          });

          setPagos((prev) =>
            prev.map((p) =>
              Number(p.id) === Number(pagoRelacionado.id)
                ? { ...p, observacion: nuevaObservacion }
                : p,
            ),
          );
        }
      }

      setCheques((prev) =>
        prev.map((c) =>
          Number(c.id) === Number(chequeObj.id)
            ? {
                ...c,
                estado: "endosado",
                endosado_a: destinatarioLimpio,
                fecha_endoso: fechaLimpia,
                observacion_endoso: textoEndoso,
              }
            : c,
        ),
      );

      setModalEndosoCheque(null);
      setChequeSeleccionadoId((prev) =>
        Number(prev) === Number(chequeObj.id) ? null : prev,
      );

      mostrarAviso(
        "Cheque endosado",
        `Cheque N° ${chequeObj.numero_cheque} endosado a "${destinatarioLimpio}".`,
      );

      if (onActualizado) {
        onActualizado();
      }
    } catch (err) {
      console.error("Error endosando cheque:", err);
      const msg =
        err.response?.data?.error ||
        "No se pudo marcar el cheque como endosado.";
      setErrorEndoso(msg);
      mostrarAviso("Error al endosar", msg, "error");
    } finally {
      setAccionChequeId(null);
    }
  };

  const chequesEnriquecidos = useMemo(() => {
    const mapaCli = new Map(clientes.map((c) => [Number(c.id), c.nombre]));
    const mapaPagoPorId = new Map(pagos.map((p) => [Number(p.id), p]));

    return cheques.map((ch) => {
      const pagoAsociado =
        ch.pago_id != null
          ? mapaPagoPorId.get(Number(ch.pago_id)) || null
          : null;
      return {
        ...ch,
        pagoAsociado,
        clienteNombre:
          ch.cliente_nombre ||
          mapaCli.get(Number(ch.cliente_id)) ||
          `Cliente #${ch.cliente_id}`,
      };
    });
  }, [cheques, clientes, pagos]);

  const chequesFiltrados = useMemo(
    () =>
      chequesEnriquecidos.filter(
        (ch) =>
          String(ch.estado || "pendiente").toLowerCase() === filtroEstadoCheque,
      ),
    [chequesEnriquecidos, filtroEstadoCheque],
  );

  const mostrarFormularioPago =
    clienteDeudorSeleccionado &&
    (tieneUnSoloTrabajoPendiente ||
      modoCobro === "total" ||
      modoCobro === "parcial");

  const lineasVisibles =
    modoCobro === "total" ? pagosLista.slice(0, 1) : pagosLista;

  return (
    <div style={styles.container}>
      {createPortal(
        <div style={styles.toastContainer}>
          {toasts.map((t) => (
            <div key={t.id} style={styles.toastCard(t.tipo)}>
              <div style={styles.toastBadge(t.tipo)}>
                {t.tipo === "error" ? "!" : "✓"}
              </div>
              <div>
                <div style={{ fontWeight: "800", fontSize: "0.94rem" }}>
                  {t.titulo}
                </div>
                <div style={{ fontSize: "0.84rem", color: "#475569" }}>
                  {t.mensaje}
                </div>
              </div>
            </div>
          ))}
        </div>,
        document.body,
      )}

      <div style={styles.layoutGrid}>
        <div style={styles.panel}>
          <div style={styles.panelHeader}>
            <h2 style={styles.panelTitle}>
              {clienteDeudorSeleccionado
                ? "Pago de Cliente"
                : `Clientes con Saldo Pendiente (${clientesConPendiente.length})`}
            </h2>

            {clienteDeudorSeleccionado && (
              <button
                type="button"
                onClick={handleVolverAListaClientes}
                style={styles.btnVolverChico}
              >
                ← Volver
              </button>
            )}
          </div>

          {!clienteDeudorSeleccionado ? (
            clientesConPendiente.length === 0 ? (
              <div
                style={{
                  padding: "16px",
                  backgroundColor: "#f8fafc",
                  borderRadius: "8px",
                  color: "#475569",
                  fontSize: "0.9rem",
                }}
              >
                No hay clientes con pagos pendientes.
              </div>
            ) : (
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: "8px",
                  maxHeight: "460px",
                  overflowY: "auto",
                  paddingRight: "2px",
                }}
              >
                {clientesConPendiente.map((cli) => (
                  <div key={cli.id} style={styles.deudorRow}>
                    <button
                      type="button"
                      onClick={() => handleSeleccionarCliente(cli.id)}
                      style={styles.deudorClickArea}
                    >
                      <div
                        style={{
                          fontWeight: "800",
                          fontSize: "0.92rem",
                          color: "#0f172a",
                        }}
                      >
                        {cli.nombre}
                      </div>
                      <div
                        style={{
                          fontSize: "0.78rem",
                          color: "#64748b",
                          marginTop: "2px",
                        }}
                      >
                        Trabajos pendientes: {cli.trabajosPendientes.length} ·
                        Pagado: {formatearMoneda(cli.totalPagado)}
                      </div>
                    </button>

                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: "8px",
                      }}
                    >
                      <span
                        style={{
                          fontWeight: "900",
                          fontSize: "0.95rem",
                          color: "#b91c1c",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {formatearMoneda(cli.saldoPendiente)}
                      </span>

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setDetalleClienteId(cli.id);
                        }}
                        style={styles.btnVerDetalle}
                      >
                        Ver detalle
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )
          ) : (
            <>
              <div style={styles.deudorResumenBox}>
                <div>
                  <div
                    style={{
                      fontWeight: "800",
                      fontSize: "0.96rem",
                      color: "#0f172a",
                    }}
                  >
                    {clienteDeudorSeleccionado.nombre}
                  </div>
                  <div
                    style={{
                      fontSize: "0.78rem",
                      color: "#166534",
                      marginTop: "2px",
                    }}
                  >
                    Trabajos pendientes:{" "}
                    {clienteDeudorSeleccionado.trabajosPendientes.length} ·
                    Pagado:{" "}
                    {formatearMoneda(clienteDeudorSeleccionado.totalPagado)}
                  </div>
                </div>

                <div style={{ textAlign: "right" }}>
                  <div
                    style={{
                      fontSize: "0.72rem",
                      fontWeight: "700",
                      color: "#475569",
                    }}
                  >
                    Saldo pendiente
                  </div>
                  <div
                    style={{
                      fontWeight: "900",
                      fontSize: "1rem",
                      color: "#b91c1c",
                    }}
                  >
                    {formatearMoneda(clienteDeudorSeleccionado.saldoPendiente)}
                  </div>
                </div>
              </div>

              {!tieneUnSoloTrabajoPendiente && !modoCobro && (
                <div style={styles.modoSelectorBox}>
                  <div
                    style={{
                      fontWeight: "800",
                      fontSize: "0.9rem",
                      color: "#14532d",
                      marginBottom: "10px",
                    }}
                  >
                    ¿Cómo querés registrar el cobro?
                  </div>
                  <div
                    style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}
                  >
                    <button
                      type="button"
                      onClick={handleElegirCobrarTotal}
                      style={styles.btnModoPrimario}
                    >
                      Cobrar el total
                    </button>
                    <button
                      type="button"
                      onClick={handleElegirCobrarUnaParte}
                      style={styles.btnModoSecundarioVerde}
                    >
                      Cobrar un trabajo
                    </button>
                  </div>
                </div>
              )}

              {mostrarFormularioPago && (
                <form onSubmit={handleRegistrarPago} style={styles.section}>
                  <div style={styles.colHeader}>
                    <h3 style={styles.sectionTitle}>
                      {tieneUnSoloTrabajoPendiente
                        ? "Cobrar trabajo pendiente"
                        : modoCobro === "total"
                          ? "Cobrar el total"
                          : "Cobrar una parte"}
                    </h3>

                    <div
                      style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}
                    >
                      {!tieneUnSoloTrabajoPendiente && (
                        <button
                          type="button"
                          onClick={() => {
                            setModoCobro(null);
                            setTrabajoSeleccionadoId("");
                            setErrorPago("");
                          }}
                          style={styles.btnVolverChico}
                        >
                          Cambiar opción
                        </button>
                      )}

                      {modoCobro !== "total" && (
                        <button
                          type="button"
                          onClick={agregarMetodoPago}
                          style={styles.btnAgregarMetodo}
                        >
                          + Agregar método de pago
                        </button>
                      )}
                    </div>
                  </div>

                  {errorPago && (
                    <div style={styles.alertaError}>{errorPago}</div>
                  )}

                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns:
                        "repeat(auto-fit, minmax(170px, 1fr))",
                      gap: "10px",
                      marginBottom: "10px",
                    }}
                  >
                    <div>
                      <label style={styles.label}>Fecha de Pago *</label>
                      <input
                        type="date"
                        value={fechaPago}
                        onChange={(e) => setFechaPago(e.target.value)}
                        style={styles.input}
                      />
                    </div>

                    {!tieneUnSoloTrabajoPendiente &&
                      modoCobro === "parcial" && (
                        <div>
                          <label style={styles.label}>
                            Trabajo disponible a cobrar *
                          </label>
                          <select
                            value={trabajoSeleccionadoId}
                            onChange={(e) =>
                              handleCambiarTrabajoParcial(e.target.value)
                            }
                            style={styles.select}
                          >
                            {clienteDeudorSeleccionado.trabajosPendientes.map(
                              (tr) => (
                                <option key={tr.id} value={tr.id}>
                                  {formatearFechaCorta(tr.fecha)} ·{" "}
                                  {tr.tituloTrabajo} (Debe{" "}
                                  {formatearMoneda(tr.saldoTrabajo)})
                                </option>
                              ),
                            )}
                          </select>
                        </div>
                      )}
                  </div>

                  <div
                    style={{
                      display: "flex",
                      flexDirection: "column",
                      gap: "10px",
                    }}
                  >
                    {lineasVisibles.map((p, idx) => {
                      const esCheque = esTipoCheque(p.tipo_pago_id);
                      return (
                        <div
                          key={p.uid}
                          style={{
                            border: "1px solid #cbd5e1",
                            borderRadius: "10px",
                            padding: "11px",
                            backgroundColor: "#ffffff",
                          }}
                        >
                          <div
                            style={{
                              display: "flex",
                              justifyContent: "space-between",
                              alignItems: "center",
                              gap: "8px",
                              marginBottom: "8px",
                              flexWrap: "wrap",
                            }}
                          >
                            <span
                              style={{
                                fontSize: "0.8rem",
                                fontWeight: "800",
                                color: "#334155",
                              }}
                            >
                              {modoCobro === "total"
                                ? "Método de pago"
                                : `Método #${idx + 1}`}
                            </span>

                            <div style={{ display: "flex", gap: "6px" }}>
                              <button
                                type="button"
                                onClick={() =>
                                  actualizarPago(p.uid, {
                                    mostrarObservacion: !p.mostrarObservacion,
                                    observacion: p.mostrarObservacion
                                      ? ""
                                      : p.observacion,
                                  })
                                }
                                style={styles.btnObsChico(p.mostrarObservacion)}
                              >
                                {p.mostrarObservacion
                                  ? "Ocultar observación"
                                  : "+ Agregar observación"}
                              </button>

                              {modoCobro !== "total" &&
                                pagosLista.length > 1 && (
                                  <button
                                    type="button"
                                    onClick={() => quitarLineaPago(p.uid)}
                                    style={styles.btnQuitarPago}
                                  >
                                    Quitar
                                  </button>
                                )}
                            </div>
                          </div>

                          <div
                            style={{
                              display: "grid",
                              gridTemplateColumns:
                                "repeat(auto-fit, minmax(160px, 1fr))",
                              gap: "8px",
                            }}
                          >
                            <div>
                              <label style={styles.label}>
                                Método de Pago *
                              </label>
                              <select
                                value={p.tipo_pago_id}
                                onChange={(e) =>
                                  actualizarPago(p.uid, {
                                    tipo_pago_id: e.target.value,
                                  })
                                }
                                style={styles.select}
                              >
                                {tiposPago.map((tp) => (
                                  <option key={tp.id} value={tp.id}>
                                    {tp.nombre}
                                  </option>
                                ))}
                              </select>
                            </div>

                            <div>
                              <label style={styles.label}>Monto Pagado *</label>
                              <input
                                type="number"
                                step="1"
                                inputMode="numeric"
                                placeholder="0"
                                value={p.monto}
                                onChange={(e) =>
                                  actualizarPago(p.uid, {
                                    monto: e.target.value,
                                  })
                                }
                                style={styles.input}
                              />
                            </div>
                          </div>

                          {p.mostrarObservacion && (
                            <div style={{ marginTop: "8px" }}>
                              <label style={styles.label}>
                                Observación (opcional)
                              </label>
                              <input
                                type="text"
                                placeholder="Escribí una observación..."
                                value={p.observacion}
                                onChange={(e) =>
                                  actualizarPago(p.uid, {
                                    observacion: e.target.value,
                                  })
                                }
                                style={styles.input}
                              />
                            </div>
                          )}

                          {esCheque && (
                            <div
                              style={{
                                borderTop: "1px dashed #bbf7d0",
                                paddingTop: "9px",
                                marginTop: "9px",
                              }}
                            >
                              <div
                                style={{ ...styles.label, marginBottom: "6px" }}
                              >
                                Datos del Cheque ({formatearMoneda(p.monto)}) ·
                                Estado inicial: Pendiente
                              </div>
                              <div
                                style={{
                                  display: "grid",
                                  gridTemplateColumns:
                                    "repeat(auto-fit, minmax(145px, 1fr))",
                                  gap: "8px",
                                }}
                              >
                                <div>
                                  <label style={styles.label}>
                                    Número de Cheque *
                                  </label>
                                  <input
                                    type="text"
                                    inputMode="numeric"
                                    placeholder="Ej: 12345678"
                                    value={p.cheque.numero_cheque}
                                    onChange={(e) =>
                                      actualizarChequePago(p.uid, {
                                        numero_cheque: e.target.value,
                                      })
                                    }
                                    style={styles.input}
                                  />
                                </div>

                                <div>
                                  <label style={styles.label}>Banco *</label>
                                  <input
                                    type="text"
                                    placeholder="Ej: Banco Provincia"
                                    value={p.cheque.banco}
                                    onChange={(e) =>
                                      actualizarChequePago(p.uid, {
                                        banco: e.target.value,
                                      })
                                    }
                                    style={styles.input}
                                  />
                                </div>

                                <div>
                                  <label style={styles.label}>
                                    Fecha de Cobro
                                  </label>
                                  <input
                                    type="date"
                                    min={hoyMin}
                                    value={p.cheque.fecha_cobro}
                                    onChange={(e) =>
                                      actualizarChequePago(p.uid, {
                                        fecha_cobro: e.target.value,
                                      })
                                    }
                                    style={styles.input}
                                  />
                                </div>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      marginTop: "12px",
                      gap: "10px",
                    }}
                  >
                    <span
                      style={{
                        fontSize: "0.86rem",
                        fontWeight: "800",
                        color: "#0f172a",
                      }}
                    >
                      Total a pagar: {formatearMoneda(sumaPagos)}
                    </span>

                    <button
                      type="submit"
                      disabled={guardandoPago}
                      style={{
                        ...styles.btnSuccess,
                        opacity: guardandoPago ? 0.6 : 1,
                      }}
                    >
                      {guardandoPago ? "Guardando..." : "Registrar Pago"}
                    </button>
                  </div>
                </form>
              )}
            </>
          )}
        </div>

        <div style={styles.panel}>
          <div style={styles.panelHeader}>
            <h2 style={styles.panelTitle}>
              Cheques ({chequesFiltrados.length})
            </h2>
          </div>

          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              gap: "6px",
              marginBottom: "12px",
            }}
          >
            {ESTADOS_CHEQUE.map((est) => {
              const cant = chequesEnriquecidos.filter(
                (c) =>
                  String(c.estado || "pendiente").toLowerCase() === est.key,
              ).length;
              const activa = filtroEstadoCheque === est.key;
              return (
                <button
                  key={est.key}
                  type="button"
                  onClick={() => {
                    setFiltroEstadoCheque(est.key);
                    setChequeSeleccionadoId(null);
                  }}
                  style={{
                    padding: "5px 10px",
                    borderRadius: "999px",
                    borderTop: activa
                      ? `1.5px solid ${est.color}`
                      : `1px solid ${est.border}`,
                    borderRight: activa
                      ? `1.5px solid ${est.color}`
                      : `1px solid ${est.border}`,
                    borderBottom: activa
                      ? `1.5px solid ${est.color}`
                      : `1px solid ${est.border}`,
                    borderLeft: activa
                      ? `1.5px solid ${est.color}`
                      : `1px solid ${est.border}`,
                    backgroundColor: activa ? est.bg : "#ffffff",
                    color: est.color,
                    fontSize: "0.78rem",
                    fontWeight: "700",
                    cursor: "pointer",
                  }}
                >
                  {est.label} ({cant})
                </button>
              );
            })}
          </div>

          <div style={styles.ficheroContenedor}>
            {chequesFiltrados.length === 0 ? (
              <div
                style={{
                  textAlign: "center",
                  padding: "20px 10px",
                  color: "#475569",
                  fontSize: "0.88rem",
                }}
              >
                No hay cheques en esta pestaña.
              </div>
            ) : (
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: "8px",
                  maxHeight: "430px",
                  overflowY: "auto",
                  padding: "4px 2px 6px",
                }}
              >
                {chequesFiltrados.map((ch) => {
                  const activa = Number(chequeSeleccionadoId) === Number(ch.id);
                  const levantada =
                    activa || Number(chequeHoverId) === Number(ch.id);
                  const st = estiloEstado(ch.estado);
                  const diasInfo = obtenerInfoDiasCheque(ch, ch.pagoAsociado);
                  const esPendiente =
                    String(ch.estado || "pendiente").toLowerCase() ===
                    "pendiente";
                  const ocupadoAccion =
                    Number(accionChequeId) === Number(ch.id);

                  return (
                    <div
                      key={ch.id}
                      role="button"
                      tabIndex={0}
                      onClick={() =>
                        setChequeSeleccionadoId((prev) =>
                          Number(prev) === Number(ch.id) ? null : ch.id,
                        )
                      }
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          setChequeSeleccionadoId((prev) =>
                            Number(prev) === Number(ch.id) ? null : ch.id,
                          );
                        }
                      }}
                      onMouseEnter={() => setChequeHoverId(ch.id)}
                      onMouseLeave={() => setChequeHoverId(null)}
                      style={styles.chequeFicha(activa, levantada)}
                    >
                      <div
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          gap: "8px",
                        }}
                      >
                        <span
                          style={{
                            fontWeight: "900",
                            fontSize: "0.86rem",
                            color: "#0f172a",
                          }}
                        >
                          {ch.banco} · N° {ch.numero_cheque}
                        </span>

                        <span
                          style={{
                            fontSize: "0.72rem",
                            fontWeight: "800",
                            padding: "2px 8px",
                            borderRadius: "999px",
                            backgroundColor: st.bg,
                            color: st.color,
                            border: `1px solid ${st.border}`,
                          }}
                        >
                          {String(ch.estado || "pendiente").toLowerCase() ===
                          "endosado"
                            ? "Endosado"
                            : st.label}
                        </span>
                      </div>

                      <div
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "baseline",
                          gap: "8px",
                          marginTop: "4px",
                        }}
                      >
                        <span style={{ fontSize: "0.8rem", color: "#475569" }}>
                          {ch.clienteNombre} · Cobro:{" "}
                          {formatearFechaCorta(
                            ch.fecha_cobro || ch.fecha_vencimiento,
                          )}
                        </span>

                        <span
                          style={{
                            fontWeight: "900",
                            fontSize: "0.92rem",
                            color: "#0f172a",
                          }}
                        >
                          {formatearMoneda(ch.monto)}
                        </span>
                      </div>

                      <div
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          gap: "8px",
                          marginTop: "6px",
                          flexWrap: "wrap",
                        }}
                      >
                        <span
                          style={{
                            fontSize: "0.75rem",
                            fontWeight: "700",
                            color:
                              diasInfo.urgencia === "danger"
                                ? "#b91c1c"
                                : diasInfo.urgencia === "warn"
                                  ? "#b45309"
                                  : "#15803d",
                          }}
                        >
                          {diasInfo.textoPrincipal}
                        </span>

                        {esPendiente && (
                          <div style={{ display: "flex", gap: "6px" }}>
                            <button
                              type="button"
                              disabled={ocupadoAccion}
                              onClick={(e) => handleDepositarCheque(e, ch)}
                              style={styles.btnDepositar(ocupadoAccion)}
                            >
                              {ocupadoAccion ? "Procesando..." : "Depositar"}
                            </button>

                            <button
                              type="button"
                              disabled={ocupadoAccion}
                              onClick={(e) => abrirModalEndoso(e, ch)}
                              style={styles.btnEndosar(ocupadoAccion)}
                            >
                              Endosar
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>

      {clienteDetalleModal &&
        createPortal(
          <div
            style={styles.modalOverlay}
            onClick={() => setDetalleClienteId(null)}
          >
            <div style={styles.modalCard} onClick={(e) => e.stopPropagation()}>
              <button
                type="button"
                onClick={() => setDetalleClienteId(null)}
                style={styles.btnCloseX}
              >
                ✕
              </button>

              <h3
                style={{
                  margin: "0 0 4px",
                  fontSize: "1.14rem",
                  fontWeight: "800",
                }}
              >
                Detalle de Saldo · {clienteDetalleModal.nombre}
              </h3>
              <p
                style={{
                  margin: "0 0 14px",
                  fontSize: "0.84rem",
                  color: "#475569",
                }}
              >
                Saldo pendiente total:{" "}
                <strong style={{ color: "#b91c1c" }}>
                  {formatearMoneda(clienteDetalleModal.saldoPendiente)}
                </strong>
              </p>

              {clienteDetalleModal.trabajosPendientes.length === 0 ? (
                <div
                  style={{
                    padding: "14px",
                    borderRadius: "9px",
                    backgroundColor: "#f8fafc",
                    border: "1px solid #e2e8f0",
                    fontSize: "0.86rem",
                    color: "#475569",
                  }}
                >
                  El saldo pendiente proviene de trabajos sin desglose
                  individual.
                </div>
              ) : (
                <div
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    gap: "10px",
                  }}
                >
                  {clienteDetalleModal.trabajosPendientes.map((tr) => (
                    <div
                      key={tr.id}
                      style={{
                        border: "1px solid #cbd5e1",
                        borderRadius: "10px",
                        padding: "11px 13px",
                        backgroundColor: "#f8fafc",
                      }}
                    >
                      <div
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "baseline",
                          gap: "8px",
                        }}
                      >
                        <span
                          style={{
                            fontWeight: "800",
                            fontSize: "0.88rem",
                            color: "#0f172a",
                          }}
                        >
                          {formatearFechaCorta(tr.fecha)} · {tr.tituloTrabajo}
                        </span>
                        <span
                          style={{
                            fontWeight: "900",
                            fontSize: "0.92rem",
                            color: "#b91c1c",
                            whiteSpace: "nowrap",
                          }}
                        >
                          Debe {formatearMoneda(tr.saldoTrabajo)}
                        </span>
                      </div>

                      <div
                        style={{
                          fontSize: "0.78rem",
                          color: "#475569",
                          marginTop: "5px",
                        }}
                      >
                        Monto trabajo: {formatearMoneda(tr.montoTrabajo)} ·
                        Pagado: {formatearMoneda(tr.pagadoTrabajo)}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <div
                style={{
                  display: "flex",
                  justifyContent: "flex-end",
                  gap: "8px",
                  marginTop: "16px",
                }}
              >
                <button
                  type="button"
                  onClick={() => setDetalleClienteId(null)}
                  style={styles.btnSecondary}
                >
                  Cerrar
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const cliObj = clienteDetalleModal;
                    setDetalleClienteId(null);
                    configurarClienteParaCobro(cliObj);
                  }}
                  style={styles.btnSuccess}
                >
                  Registrar Pago
                </button>
              </div>
            </div>
          </div>,
          document.body,
        )}

      {modalEndosoCheque &&
        createPortal(
          <div style={styles.modalOverlay}>
            <div style={styles.modalCard}>
              <button
                type="button"
                onClick={() => setModalEndosoCheque(null)}
                style={styles.btnCloseX}
              >
                ✕
              </button>

              <h3
                style={{
                  margin: "0 0 6px",
                  fontSize: "1.12rem",
                  fontWeight: "800",
                }}
              >
                Endosar Cheque N° {modalEndosoCheque.numero_cheque}
              </h3>
              <p
                style={{
                  margin: "0 0 12px",
                  fontSize: "0.84rem",
                  color: "#475569",
                }}
              >
                {modalEndosoCheque.banco} ·{" "}
                {formatearMoneda(modalEndosoCheque.monto)} · Origen:{" "}
                {modalEndosoCheque.clienteNombre || "Cliente"}. No modifica el
                saldo del cliente.
              </p>

              {errorEndoso && (
                <div style={styles.alertaError}>{errorEndoso}</div>
              )}

              <form onSubmit={handleConfirmarEndoso}>
                <div style={{ marginBottom: "10px" }}>
                  <label style={styles.label}>
                    Entregado a / Motivo del endoso *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="Ej: Proveedor repuestos / nombre o motivo..."
                    value={endosoDestinatario}
                    onChange={(e) => {
                      setEndosoDestinatario(e.target.value);
                      if (errorEndoso) setErrorEndoso("");
                    }}
                    style={styles.input}
                  />
                </div>

                <div style={{ marginBottom: "16px", maxWidth: "200px" }}>
                  <label style={styles.label}>Fecha de Endoso</label>
                  <input
                    type="date"
                    value={endosoFecha}
                    onChange={(e) => setEndosoFecha(e.target.value)}
                    style={styles.input}
                  />
                </div>

                <div
                  style={{
                    display: "flex",
                    justifyContent: "flex-end",
                    gap: "8px",
                  }}
                >
                  <button
                    type="button"
                    onClick={() => setModalEndosoCheque(null)}
                    style={styles.btnSecondary}
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={
                      Number(accionChequeId) === Number(modalEndosoCheque.id)
                    }
                    style={styles.btnSuccess}
                  >
                    Confirmar Endoso
                  </button>
                </div>
              </form>
            </div>
          </div>,
          document.body,
        )}

      {confirmacionPago &&
        createPortal(
          <div style={styles.modalOverlay}>
            <div style={styles.modalCard}>
              <button
                type="button"
                onClick={() => setConfirmacionPago(null)}
                style={styles.btnCloseX}
              >
                ✕
              </button>

              <h3
                style={{
                  margin: "0 0 6px",
                  fontSize: "1.15rem",
                  fontWeight: "800",
                }}
              >
                ¿Estás seguro de registrar este pago?
              </h3>
              <p
                style={{
                  margin: "0 0 12px",
                  fontSize: "0.85rem",
                  color: "#475569",
                }}
              >
                Verificá los datos antes de enviar el registro:
              </p>

              <div
                style={{
                  border: "1px solid #e2e8f0",
                  borderRadius: "10px",
                  padding: "11px 13px",
                  backgroundColor: "#f8fafc",
                  fontSize: "0.85rem",
                  marginBottom: "12px",
                  display: "flex",
                  flexDirection: "column",
                  gap: "5px",
                }}
              >
                <div>
                  <strong>Cliente:</strong> {confirmacionPago.clienteNombre}
                </div>
                <div>
                  <strong>Alcance:</strong> {confirmacionPago.trabajoEtiqueta}
                </div>
                <div>
                  <strong>Fecha de pago:</strong>{" "}
                  {formatearFechaCorta(confirmacionPago.fechaPagoValor)}
                </div>
                <div>
                  <strong>Saldo pendiente actual:</strong>{" "}
                  {formatearMoneda(confirmacionPago.saldoAnterior)}
                </div>
                <div>
                  <strong>Saldo restante estimado:</strong>{" "}
                  <span style={{ color: "#15803d", fontWeight: "800" }}>
                    {formatearMoneda(confirmacionPago.saldoRestante)}
                  </span>
                </div>
              </div>

              {confirmacionPago.repartoPrevio?.length > 1 && (
                <div
                  style={{
                    border: "1px solid #bbf7d0",
                    borderRadius: "10px",
                    padding: "10px 12px",
                    backgroundColor: "#f0fdf4",
                    fontSize: "0.82rem",
                    marginBottom: "12px",
                  }}
                >
                  <div
                    style={{
                      fontWeight: "800",
                      color: "#14532d",
                      marginBottom: "6px",
                    }}
                  >
                    Reparto entre trabajos pendientes (
                    {confirmacionPago.repartoPrevio.length} registros):
                  </div>
                  <div
                    style={{
                      display: "flex",
                      flexDirection: "column",
                      gap: "4px",
                    }}
                  >
                    {confirmacionPago.repartoPrevio.map((rep, rIdx) => (
                      <div
                        key={rIdx}
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          gap: "8px",
                          color: "#0f172a",
                        }}
                      >
                        <span>{rep.trabajoTitulo}</span>
                        <strong>{formatearMoneda(rep.montoAsignado)}</strong>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  gap: "8px",
                  marginBottom: "14px",
                  flexDirection: "column",
                }}
              >
                {confirmacionPago.detallePagos.map((dp, i) => (
                  <div
                    key={i}
                    style={{
                      border: "1px solid #cbd5e1",
                      borderRadius: "8px",
                      padding: "9px 11px",
                      backgroundColor: "#ffffff",
                      fontSize: "0.84rem",
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        fontWeight: "800",
                      }}
                    >
                      <span>
                        Método #{i + 1} · {dp.tipoNombre}
                      </span>
                      <span>{formatearMoneda(dp.monto)}</span>
                    </div>
                    {dp.observacion && (
                      <div style={{ fontSize: "0.78rem", color: "#475569" }}>
                        Obs.: {dp.observacion}
                      </div>
                    )}
                    {dp.esCheque && dp.cheque && (
                      <div
                        style={{
                          fontSize: "0.78rem",
                          color: "#14532d",
                          fontWeight: "600",
                          marginTop: "4px",
                        }}
                      >
                        Cheque N° {dp.cheque.numero_cheque} · {dp.cheque.banco}{" "}
                        · Cobro: {formatearFechaCorta(dp.cheque.fecha_cobro)}
                      </div>
                    )}
                  </div>
                ))}
              </div>

              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: "10px",
                }}
              >
                <span style={{ fontWeight: "800", fontSize: "0.9rem" }}>
                  Total:{" "}
                  {formatearMoneda(confirmacionPago.montoTotalRegistrado)}
                </span>

                <div style={{ display: "flex", gap: "8px" }}>
                  <button
                    type="button"
                    onClick={() => setConfirmacionPago(null)}
                    style={styles.btnSecondary}
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    disabled={guardandoPago}
                    onClick={async () => {
                      const datos = confirmacionPago;
                      setConfirmacionPago(null);
                      await ejecutarRegistroPagoConfirmado(datos);
                    }}
                    style={styles.btnSuccess}
                  >
                    Sí, registrar pago
                  </button>
                </div>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}
