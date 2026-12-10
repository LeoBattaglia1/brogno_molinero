import { useState, useEffect, useMemo, useCallback } from "react";
import { createPortal } from "react-dom";
import api from "../api/api";

const RUTAS_PAGOS_EMPLEADOS = ["/empleados_pagos", "/empleados-pagos"];

const DIAS_SEMANA_CORTOS = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];

async function consultarPagosConFallback() {
  let ultimoError = null;
  for (const ruta of RUTAS_PAGOS_EMPLEADOS) {
    try {
      const res = await api.get(ruta);
      return { data: Array.isArray(res?.data) ? res.data : [], ruta };
    } catch (err) {
      ultimoError = err;
      if (err?.response?.status !== 404) {
        throw err;
      }
    }
  }
  if (ultimoError?.response?.status === 404) {
    return { data: [], ruta: RUTAS_PAGOS_EMPLEADOS[0] };
  }
  throw ultimoError;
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

function toISO(dateObj) {
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, "0");
  const d = String(dateObj.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function formatearFechaCorta(isoStr) {
  const dt = parseFechaLocal(isoStr);
  if (!dt) return "—";
  const d = String(dt.getDate()).padStart(2, "0");
  const m = String(dt.getMonth() + 1).padStart(2, "0");
  const y = dt.getFullYear();
  return `${d}/${m}/${y}`;
}

function obtenerClaveMesDate(dateObj) {
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, "0");
  return `${y}-${m}`;
}

function formatearNombreMes(yyyyMM) {
  if (!yyyyMM || !/^\d{4}-\d{2}$/.test(yyyyMM)) return "Mes";
  const [y, m] = yyyyMM.split("-").map(Number);
  const dt = new Date(y, m - 1, 1);
  const txt = dt.toLocaleDateString("es-AR", {
    month: "long",
    year: "numeric",
  });
  return txt.charAt(0).toUpperCase() + txt.slice(1);
}

function obtenerSemanaLunDom(isoStr) {
  const dt = parseFechaLocal(isoStr);
  if (!dt) return null;
  const diaSemana = dt.getDay();
  const diffHastaLunes = diaSemana === 0 ? -6 : 1 - diaSemana;

  const lunes = new Date(
    dt.getFullYear(),
    dt.getMonth(),
    dt.getDate() + diffHastaLunes,
  );
  const domingo = new Date(
    lunes.getFullYear(),
    lunes.getMonth(),
    lunes.getDate() + 6,
  );

  return {
    clave: toISO(lunes),
    lunesISO: toISO(lunes),
    domingoISO: toISO(domingo),
    mesInicial: obtenerClaveMesDate(lunes),
  };
}

// Solo incluye semanas cuyo LUNES pertenece al mes mostrado (year, monthIndex)
function construirSemanasDelMesInicial(year, monthIndex) {
  const claveMesObjetivo = `${year}-${String(monthIndex + 1).padStart(2, "0")}`;
  const primerDiaMes = new Date(year, monthIndex, 1);
  const ultimoDiaMes = new Date(year, monthIndex + 1, 0);

  const diaSemInicio = primerDiaMes.getDay();
  const diffInicio = diaSemInicio === 0 ? -6 : 1 - diaSemInicio;
  const primerLunes = new Date(
    year,
    monthIndex,
    primerDiaMes.getDate() + diffInicio,
  );

  const semanas = [];
  const cursor = new Date(primerLunes);

  while (cursor <= ultimoDiaMes) {
    const mesDelLunes = obtenerClaveMesDate(cursor);
    if (mesDelLunes === claveMesObjetivo) {
      const lunesISO = toISO(cursor);
      const domingo = new Date(
        cursor.getFullYear(),
        cursor.getMonth(),
        cursor.getDate() + 6,
      );
      const dias = [];
      for (let i = 0; i < 7; i++) {
        const dObj = new Date(
          cursor.getFullYear(),
          cursor.getMonth(),
          cursor.getDate() + i,
        );
        dias.push({
          iso: toISO(dObj),
          diaCorto: DIAS_SEMANA_CORTOS[i],
          diaNumero: dObj.getDate(),
          mesNumero: dObj.getMonth() + 1,
          esMesActual:
            dObj.getMonth() === monthIndex && dObj.getFullYear() === year,
        });
      }

      semanas.push({
        clave: lunesISO,
        lunesISO,
        domingoISO: toISO(domingo),
        mesInicial: mesDelLunes,
        dias,
      });
    }
    cursor.setDate(cursor.getDate() + 7);
  }

  return semanas;
}

function resolverSueldoVigente(fechaRefISO, historial, sueldoActualFallback) {
  if (!Array.isArray(historial) || historial.length === 0) {
    return Number(sueldoActualFallback || 0);
  }
  const ref = parseFechaLocal(fechaRefISO)?.getTime() ?? Infinity;
  let vigente = Number(
    historial[0].sueldo_semanal || sueldoActualFallback || 0,
  );

  for (const item of historial) {
    const desde = parseFechaLocal(item.vigente_desde)?.getTime();
    if (desde !== null && desde <= ref) {
      vigente = Number(item.sueldo_semanal || 0);
    }
  }
  return vigente;
}

function formatearMoneda(valor) {
  const num = Number(valor || 0);
  return num.toLocaleString("es-AR", {
    style: "currency",
    currency: "ARS",
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  });
}

function obtenerEstadoNumerico(valor) {
  const n = Number(valor);
  if (n === 2) return 2;
  if (n === 1 || valor === true) return 1;
  return 0;
}

function obtenerSueldoSemanal(emp) {
  const val = emp?.sueldo_semanal ?? emp?.sueldo ?? emp?.sueldoSemanal ?? 0;
  const num = Number(val);
  return Number.isNaN(num) ? 0 : num;
}

function obtenerIniciales(nombre = "") {
  const partes = String(nombre).trim().split(/\s+/).filter(Boolean);
  if (partes.length === 0) return "EM";
  if (partes.length === 1) return partes[0].slice(0, 2).toUpperCase();
  return `${partes[0][0]}${partes[partes.length - 1][0]}`.toUpperCase();
}

function etiquetaModalidadLista(estadoNum) {
  if (estadoNum === 2) return "Sueldo semanal";
  if (estadoNum === 1) return "Por trabajo / eventual";
  return "Inactivo";
}

const PALETA_AVATAR = [
  { bg: "#dbeafe", color: "#1e40af", border: "#93c5fd" },
  { bg: "#dcfce7", color: "#166534", border: "#86efac" },
  { bg: "#f3e8ff", color: "#6b21a8", border: "#d8b4fe" },
  { bg: "#ffedd5", color: "#9a3412", border: "#fdba74" },
  { bg: "#e0f2fe", color: "#075985", border: "#7dd3fc" },
  { bg: "#fce7f3", color: "#9d174d", border: "#f9a8d4" },
];

function estiloAvatar(idOrIndex = 0) {
  const idx = Math.abs(Number(idOrIndex) || 0) % PALETA_AVATAR.length;
  return PALETA_AVATAR[idx];
}

function IconoLapiz({ size = 14 }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.1"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M12 20h9" />
      <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
    </svg>
  );
}

function IconoDetalle() {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width="15"
      height="15"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.1"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
      <polyline points="14 2 14 8 20 8" />
      <line x1="16" y1="13" x2="8" y2="13" />
      <line x1="16" y1="17" x2="8" y2="17" />
    </svg>
  );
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
    flexWrap: "wrap",
  },
  panelTitle: {
    margin: 0,
    fontSize: "1.02rem",
    fontWeight: "800",
    color: "#0f172a",
  },
  credencialCard: (seleccionada, estadoNum) => ({
    width: "100%",
    textAlign: "left",
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: "12px",
    padding: "11px 13px",
    borderRadius: "11px",
    border: seleccionada ? "2px solid #0f172a" : "1px solid #e2e8f0",
    borderLeft: seleccionada
      ? "6px solid #2563eb"
      : `6px solid ${estadoNum === 2 ? "#7c3aed" : estadoNum === 1 ? "#16a34a" : "#94a3b8"}`,
    backgroundColor: seleccionada ? "#f8fafc" : "#ffffff",
    opacity: estadoNum === 0 ? 0.75 : 1,
    cursor: "pointer",
    transition:
      "transform 0.15s ease, box-shadow 0.15s ease, border-color 0.15s ease",
    boxShadow: seleccionada
      ? "0 10px 20px -6px rgba(15, 23, 42, 0.18)"
      : "0 2px 6px rgba(15, 23, 42, 0.04)",
  }),
  avatarBadge: (av) => ({
    width: "42px",
    height: "42px",
    borderRadius: "12px",
    backgroundColor: av.bg,
    color: av.color,
    border: `1.5px solid ${av.border}`,
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    fontWeight: "900",
    fontSize: "0.92rem",
    flexShrink: 0,
    letterSpacing: "0.03em",
  }),
  pillModalidad: (estadoNum) => {
    if (estadoNum === 2) {
      return {
        display: "inline-flex",
        alignItems: "center",
        padding: "2px 8px",
        borderRadius: "999px",
        fontSize: "0.72rem",
        fontWeight: "800",
        backgroundColor: "#ede9fe",
        color: "#5b21b6",
        border: "1px solid #c4b5fd",
      };
    }
    if (estadoNum === 1) {
      return {
        display: "inline-flex",
        alignItems: "center",
        padding: "2px 8px",
        borderRadius: "999px",
        fontSize: "0.72rem",
        fontWeight: "800",
        backgroundColor: "#dcfce7",
        color: "#166534",
        border: "1px solid #86efac",
      };
    }
    return {
      display: "inline-flex",
      alignItems: "center",
      padding: "2px 8px",
      borderRadius: "999px",
      fontSize: "0.72rem",
      fontWeight: "800",
      backgroundColor: "#f1f5f9",
      color: "#475569",
      border: "1px solid #cbd5e1",
    };
  },
  fichaHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    gap: "10px",
    padding: "12px 14px",
    borderRadius: "11px",
    backgroundColor: "#f8fafc",
    border: "1px solid #e2e8f0",
    marginBottom: "14px",
  },
  section: {
    border: "1px solid #e2e8f0",
    borderRadius: "10px",
    padding: "13px",
    backgroundColor: "#f8fafc",
    marginTop: "12px",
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
  btnPrimary: {
    padding: "8px 13px",
    backgroundColor: "#2563eb",
    color: "#ffffff",
    border: "none",
    borderRadius: "8px",
    cursor: "pointer",
    fontWeight: "700",
    fontSize: "0.82rem",
    whiteSpace: "nowrap",
  },
  btnEditarDiscreto: {
    display: "inline-flex",
    alignItems: "center",
    gap: "5px",
    padding: "6px 10px",
    borderRadius: "8px",
    border: "1px solid #cbd5e1",
    backgroundColor: "#ffffff",
    color: "#334155",
    cursor: "pointer",
    fontWeight: "600",
    fontSize: "0.8rem",
    flexShrink: 0,
    whiteSpace: "nowrap",
  },
  btnVerDetalle: {
    display: "inline-flex",
    alignItems: "center",
    gap: "7px",
    padding: "8px 14px",
    borderRadius: "9px",
    border: "1px solid #99f6e4",
    background: "linear-gradient(135deg, #f0fdfa 0%, #ccfbf1 100%)",
    color: "#0f766e",
    cursor: "pointer",
    fontWeight: "700",
    fontSize: "0.86rem",
    letterSpacing: "0.01em",
    boxShadow: "0 2px 8px rgba(15, 118, 110, 0.14)",
    transition: "all 0.18s ease",
    whiteSpace: "nowrap",
  },
  btnSuccess: {
    padding: "10px 16px",
    background: "linear-gradient(135deg, #2e6f40 0%, #1d4d2b 100%)",
    color: "#ffffff",
    border: "none",
    borderRadius: "8px",
    cursor: "pointer",
    fontSize: "0.88rem",
    fontWeight: "700",
    boxShadow: "0 4px 12px rgba(46, 111, 64, 0.25)",
    whiteSpace: "nowrap",
  },
  btnSecondary: (deshabilitado = false) => ({
    padding: "8px 13px",
    backgroundColor: deshabilitado ? "#cbd5e1" : "#475569",
    color: deshabilitado ? "#64748b" : "#ffffff",
    border: "none",
    borderRadius: "8px",
    cursor: deshabilitado ? "not-allowed" : "pointer",
    fontWeight: "700",
    fontSize: "0.82rem",
    whiteSpace: "nowrap",
  }),
  alertaError: {
    backgroundColor: "#fef2f2",
    border: "1px solid #fca5a5",
    color: "#991b1b",
    padding: "10px 12px",
    borderRadius: "8px",
    fontSize: "0.85rem",
    fontWeight: "700",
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
    padding: "24px 28px",
    borderRadius: "14px",
    maxWidth: "480px",
    width: "92vw",
    maxHeight: "92vh",
    overflowY: "auto",
    boxShadow: "0 24px 48px -12px rgba(0, 0, 0, 0.4)",
    position: "relative",
    boxSizing: "border-box",
  },
  modalDetalleGrande: {
    backgroundColor: "#ffffff",
    color: "#0f172a",
    padding: "24px 28px",
    borderRadius: "14px",
    maxWidth: "1160px",
    width: "96vw",
    maxHeight: "92vh",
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
  calendarHeaderNav: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: "12px",
    gap: "10px",
  },
  calendarTable: {
    width: "100%",
    borderCollapse: "collapse",
    tableLayout: "fixed",
  },
  calendarTh: {
    backgroundColor: "#f1f5f9",
    border: "1px solid #cbd5e1",
    padding: "8px 6px",
    textAlign: "center",
    color: "#0f172a",
    fontWeight: "700",
    fontSize: "0.78rem",
  },
  calendarCell: {
    border: "1px solid #cbd5e1",
    height: "92px",
    verticalAlign: "top",
    padding: "6px",
    backgroundColor: "#ffffff",
    color: "#0f172a",
  },
  calendarCellToday: {
    border: "2px solid #2563eb",
    height: "92px",
    verticalAlign: "top",
    padding: "6px",
    backgroundColor: "#eff6ff",
    color: "#0f172a",
  },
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
    border: `1px solid ${tipo === "error" ? "#fecaca" : "#bbf7d0"}`,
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

export default function Empleados({ onActualizado }) {
  const [empleados, setEmpleados] = useState([]);
  const [pagosEmpleados, setPagosEmpleados] = useState([]);
  const [historialSueldos, setHistorialSueldos] = useState([]);
  const [empleadoSeleccionadoId, setEmpleadoSeleccionadoId] = useState(null);
  const [verEmpleadosActivos, setVerEmpleadosActivos] = useState(true);

  // Modal nuevo empleado
  const [modalNuevoEmpleado, setModalNuevoEmpleado] = useState(false);
  const [nuevoNombre, setNuevoNombre] = useState("");
  const [nuevoTelefono, setNuevoTelefono] = useState("");
  const [tipoSueldoNuevo, setTipoSueldoNuevo] = useState("eventual");
  const [nuevoSueldoSemanal, setNuevoSueldoSemanal] = useState("");
  const [errorNuevoEmpleado, setErrorNuevoEmpleado] = useState("");
  const [creandoEmpleado, setCreandoEmpleado] = useState(false);

  // Modal editar empleado
  const [empleadoEditando, setEmpleadoEditando] = useState(null);
  const [editNombre, setEditNombre] = useState("");
  const [editTelefono, setEditTelefono] = useState("");
  const [editActivo, setEditActivo] = useState("1");
  const [editSueldoSemanal, setEditSueldoSemanal] = useState("");
  const [editVigenteDesde, setEditVigenteDesde] = useState(() => hoyISO());
  const [errorEditarEmpleado, setErrorEditarEmpleado] = useState("");
  const [guardandoEdicion, setGuardandoEdicion] = useState(false);

  // Modal ver detalle + mes del calendario
  const [modalDetalleEmpleado, setModalDetalleEmpleado] = useState(false);
  const [fechaCalendario, setFechaCalendario] = useState(() => new Date());

  // Formulario nuevo pago
  const [fechaPago, setFechaPago] = useState(() => hoyISO());
  const [montoPago, setMontoPago] = useState("");
  const [observacionPago, setObservacionPago] = useState("");
  const [errorPago, setErrorPago] = useState("");
  const [confirmacionPago, setConfirmacionPago] = useState(null);
  const [guardandoPago, setGuardandoPago] = useState(false);

  const [toasts, setToasts] = useState([]);

  const mostrarAviso = useCallback((titulo, mensaje, tipo = "success") => {
    const id = `${Date.now()}-${Math.random()}`;
    setToasts((prev) => [...prev, { id, titulo, mensaje, tipo }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3600);
  }, []);

  const cargarDatos = useCallback(async () => {
    try {
      const [resEmp, resPag] = await Promise.all([
        api.get("/empleados"),
        consultarPagosConFallback(),
      ]);

      const listaEmp = Array.isArray(resEmp?.data) ? resEmp.data : [];
      const listaPag = Array.isArray(resPag?.data) ? resPag.data : [];

      setEmpleados(listaEmp);
      setPagosEmpleados(listaPag);
    } catch (err) {
      console.error("Error cargando Empleados:", err);
      mostrarAviso(
        "Error de conexión",
        "No se pudieron cargar los empleados y sus pagos.",
        "error",
      );
    }
  }, [mostrarAviso]);

  useEffect(() => {
    cargarDatos();
  }, [cargarDatos]);

  useEffect(() => {
    if (!modalDetalleEmpleado || !empleadoSeleccionadoId) {
      return;
    }
    let cancelado = false;

    async function cargarHistorial() {
      try {
        const res = await api.get(`/empleados/${empleadoSeleccionadoId}`);
        if (cancelado) return;
        const hist = Array.isArray(res?.data?.historial_sueldos)
          ? res.data.historial_sueldos
          : [];
        setHistorialSueldos(hist);
      } catch {
        try {
          const resAlt = await api.get(
            `/empleados/${empleadoSeleccionadoId}/sueldos`,
          );
          if (!cancelado) {
            setHistorialSueldos(Array.isArray(resAlt?.data) ? resAlt.data : []);
          }
        } catch {
          if (!cancelado) setHistorialSueldos([]);
        }
      }
    }

    cargarHistorial();
    return () => {
      cancelado = true;
    };
  }, [modalDetalleEmpleado, empleadoSeleccionadoId]);

  const pagosPorEmpleado = useMemo(() => {
    const mapa = new Map();
    for (const p of pagosEmpleados) {
      const eid = Number(p.empleado_id);
      const arr = mapa.get(eid) || [];
      arr.push(p);
      mapa.set(eid, arr);
    }
    for (const [eid, arr] of mapa.entries()) {
      arr.sort((a, b) => {
        const fa = String(a.fecha || a.creado_en || "");
        const fb = String(b.fecha || b.creado_en || "");
        if (fb !== fa) return fb.localeCompare(fa);
        return Number(b.id || 0) - Number(a.id || 0);
      });
      mapa.set(eid, arr);
    }
    return mapa;
  }, [pagosEmpleados]);

  const empleadosEnriquecidos = useMemo(() => {
    return empleados.map((emp, idx) => {
      const eid = Number(emp.id);
      const pagosEmp = pagosPorEmpleado.get(eid) || [];
      const totalPagado = pagosEmp.reduce(
        (acc, p) => acc + Number(p.monto || 0),
        0,
      );
      const estadoNum = obtenerEstadoNumerico(emp.activo);
      const sueldoSemanal = obtenerSueldoSemanal(emp);

      return {
        ...emp,
        _idx: idx,
        estadoNum,
        sueldoSemanal,
        activoBool: estadoNum === 1 || estadoNum === 2,
        pagos: pagosEmp,
        totalPagado,
      };
    });
  }, [empleados, pagosPorEmpleado]);

  const empleadosVisibles = useMemo(() => {
    if (!verEmpleadosActivos) return empleadosEnriquecidos;
    return empleadosEnriquecidos.filter((e) => e.estadoNum !== 0);
  }, [empleadosEnriquecidos, verEmpleadosActivos]);

  const empleadoSeleccionado = useMemo(
    () =>
      empleadosEnriquecidos.find(
        (e) => Number(e.id) === Number(empleadoSeleccionadoId),
      ) || null,
    [empleadosEnriquecidos, empleadoSeleccionadoId],
  );

  const mesInicioEmpleado = useMemo(() => {
    if (!empleadoSeleccionado) return null;

    const candidatos = [];
    if (empleadoSeleccionado.creado_en) {
      const dtAlta = parseFechaLocal(empleadoSeleccionado.creado_en);
      if (dtAlta) candidatos.push(dtAlta);
    }
    for (const h of historialSueldos) {
      const dtVig = parseFechaLocal(h.vigente_desde);
      if (dtVig) candidatos.push(dtVig);
    }
    for (const p of empleadoSeleccionado.pagos) {
      const dtPago = parseFechaLocal(p.fecha);
      if (dtPago) candidatos.push(dtPago);
    }

    if (candidatos.length === 0) {
      const ahora = new Date();
      return { year: ahora.getFullYear(), monthIndex: ahora.getMonth() };
    }

    candidatos.sort((a, b) => a.getTime() - b.getTime());
    const masAntigua = candidatos[0];
    return {
      year: masAntigua.getFullYear(),
      monthIndex: masAntigua.getMonth(),
    };
  }, [empleadoSeleccionado, historialSueldos]);

  const puedeIrMesAnterior = useMemo(() => {
    if (!mesInicioEmpleado) return false;
    const anioActual = fechaCalendario.getFullYear();
    const mesActual = fechaCalendario.getMonth();
    if (anioActual > mesInicioEmpleado.year) return true;
    if (anioActual === mesInicioEmpleado.year) {
      return mesActual > mesInicioEmpleado.monthIndex;
    }
    return false;
  }, [fechaCalendario, mesInicioEmpleado]);

  // Calendario con semanas cuyo lunes pertenece al mes mostrado + monto y observación por día
  const datosCalendario = useMemo(() => {
    if (!empleadoSeleccionado) {
      return { semanas: [], resumenMesVisible: null };
    }

    const anio = fechaCalendario.getFullYear();
    const mesIdx = fechaCalendario.getMonth();
    const claveMesVisible = `${anio}-${String(mesIdx + 1).padStart(2, "0")}`;
    const esSueldoFijo = empleadoSeleccionado.estadoNum === 2;

    const pagosPorDia = new Map();
    let totalCobradoMesVisible = 0;

    for (const pg of empleadoSeleccionado.pagos) {
      const f = String(pg.fecha || "").slice(0, 10);
      const monto = Number(pg.monto || 0);
      if (!f) continue;

      const entry = pagosPorDia.get(f) || { monto: 0, obsList: [] };
      entry.monto += monto;
      if (pg.observacion && String(pg.observacion).trim()) {
        entry.obsList.push(String(pg.observacion).trim());
      }
      pagosPorDia.set(f, entry);

      const semPago = obtenerSemanaLunDom(f);
      if (semPago && semPago.mesInicial === claveMesVisible) {
        totalCobradoMesVisible += monto;
      }
    }

    const sueldoActual = empleadoSeleccionado.sueldoSemanal;
    const semanasRaw = construirSemanasDelMesInicial(anio, mesIdx);

    const semanas = semanasRaw.map((sem) => {
      const sueldoSemana = esSueldoFijo
        ? resolverSueldoVigente(sem.domingoISO, historialSueldos, sueldoActual)
        : 0;
      const diasConMonto = sem.dias.map((d) => {
        const infoDia = pagosPorDia.get(d.iso);
        return {
          ...d,
          montoDia: infoDia ? infoDia.monto : 0,
          observacionDia: infoDia ? infoDia.obsList.join(" · ") : "",
        };
      });
      const totalSemana = diasConMonto.reduce((acc, d) => acc + d.montoDia, 0);

      return {
        ...sem,
        sueldoSemana,
        dias: diasConMonto,
        totalSemana,
      };
    });

    const totalCorrespondienteMesVisible = esSueldoFijo
      ? semanas.reduce((acc, s) => acc + s.sueldoSemana, 0)
      : 0;

    return {
      semanas,
      resumenMesVisible: {
        claveMes: claveMesVisible,
        nombreMes: formatearNombreMes(claveMesVisible),
        cantidadSemanas: semanas.length,
        totalCorrespondiente: totalCorrespondienteMesVisible,
        totalCobrado: totalCobradoMesVisible,
      },
    };
  }, [empleadoSeleccionado, fechaCalendario, historialSueldos]);

  const handleSeleccionarEmpleado = (empId) => {
    setEmpleadoSeleccionadoId(Number(empId));
    setErrorPago("");
    setFechaPago(hoyISO());
    setMontoPago("");
    setObservacionPago("");
  };

  const buscarEmpleadoDuplicado = (nombre, telefono, excluirId = null) => {
    const nombreNorm = String(nombre || "")
      .trim()
      .toLowerCase()
      .replace(/\s+/g, " ");
    const telLimpio = String(telefono || "").replace(/\D/g, "");

    return empleados.find((emp) => {
      if (excluirId != null && Number(emp.id) === Number(excluirId)) {
        return false;
      }
      const empNombreNorm = String(emp.nombre || "")
        .trim()
        .toLowerCase()
        .replace(/\s+/g, " ");
      if (nombreNorm && empNombreNorm === nombreNorm) return true;

      const empTelLimpio = String(emp.telefono || "").replace(/\D/g, "");
      if (telLimpio && telLimpio.length >= 6 && empTelLimpio === telLimpio) {
        return true;
      }
      return false;
    });
  };

  const handleCrearEmpleado = async (e) => {
    e.preventDefault();
    setErrorNuevoEmpleado("");

    const nombreTrim = nuevoNombre.trim();
    const telTrim = nuevoTelefono.trim();
    const esSemanal = tipoSueldoNuevo === "semanal";
    const sueldoNum = Number(nuevoSueldoSemanal);

    if (!nombreTrim) {
      setErrorNuevoEmpleado("Ingresá el nombre del empleado.");
      return;
    }

    if (esSemanal) {
      if (
        nuevoSueldoSemanal === "" ||
        Number.isNaN(sueldoNum) ||
        sueldoNum <= 0
      ) {
        setErrorNuevoEmpleado("Ingresá un sueldo semanal válido mayor a 0.");
        return;
      }
    }

    const duplicado = buscarEmpleadoDuplicado(nombreTrim, telTrim);
    if (duplicado) {
      const msg = `Ya existe un empleado con ese dato (${duplicado.nombre}).`;
      setErrorNuevoEmpleado(msg);
      mostrarAviso("Empleado ya existe", msg, "error");
      return;
    }

    setCreandoEmpleado(true);
    try {
      const activoCrear = esSemanal ? 2 : 1;
      const res = await api.post("/empleados", {
        nombre: nombreTrim,
        telefono: telTrim || null,
        activo: activoCrear,
        sueldo_semanal: esSemanal ? sueldoNum : null,
        vigente_desde: esSemanal ? hoyISO() : null,
      });

      await cargarDatos();
      if (res.data?.id) {
        setEmpleadoSeleccionadoId(Number(res.data.id));
      }

      setNuevoNombre("");
      setNuevoTelefono("");
      setTipoSueldoNuevo("eventual");
      setNuevoSueldoSemanal("");
      setModalNuevoEmpleado(false);
      mostrarAviso("Empleado creado", `${nombreTrim} se agregó correctamente.`);

      if (onActualizado) onActualizado();
    } catch (err) {
      console.error("Error creando empleado:", err);
      const msg = err.response?.data?.error || "No se pudo crear el empleado.";
      setErrorNuevoEmpleado(msg);
      mostrarAviso("Error al crear empleado", msg, "error");
    } finally {
      setCreandoEmpleado(false);
    }
  };

  const abrirModalEditarEmpleado = (empObj) => {
    setErrorEditarEmpleado("");
    setEmpleadoEditando(empObj);
    setEditNombre(empObj.nombre || "");
    setEditTelefono(empObj.telefono || "");
    const estadoActual = obtenerEstadoNumerico(empObj.activo);
    setEditActivo(String(estadoActual));
    setEditSueldoSemanal(
      obtenerSueldoSemanal(empObj) > 0
        ? String(obtenerSueldoSemanal(empObj))
        : "",
    );
    setEditVigenteDesde(hoyISO());
  };

  const handleGuardarEdicionEmpleado = async (e) => {
    e.preventDefault();
    if (!empleadoEditando?.id) return;
    setErrorEditarEmpleado("");

    const nombreTrim = editNombre.trim();
    const telTrim = editTelefono.trim();
    const estadoNum = obtenerEstadoNumerico(editActivo);
    const sueldoNuevoNum = Number(editSueldoSemanal);

    if (!nombreTrim) {
      setErrorEditarEmpleado("Ingresá el nombre del empleado.");
      return;
    }

    if (estadoNum === 2) {
      if (
        editSueldoSemanal === "" ||
        Number.isNaN(sueldoNuevoNum) ||
        sueldoNuevoNum <= 0
      ) {
        setErrorEditarEmpleado("Ingresá un sueldo semanal válido mayor a 0.");
        return;
      }
    }

    const duplicado = buscarEmpleadoDuplicado(
      nombreTrim,
      telTrim,
      empleadoEditando.id,
    );
    if (duplicado) {
      const msg = `Ya existe otro empleado con ese dato (${duplicado.nombre}).`;
      setErrorEditarEmpleado(msg);
      mostrarAviso("Dato duplicado", msg, "error");
      return;
    }

    setGuardandoEdicion(true);
    try {
      const payload = {
        nombre: nombreTrim,
        telefono: telTrim || null,
        activo: estadoNum,
        sueldo_semanal: estadoNum === 2 ? sueldoNuevoNum : null,
        vigente_desde: estadoNum === 2 ? editVigenteDesde || hoyISO() : null,
      };

      try {
        await api.patch(`/empleados/${empleadoEditando.id}`, payload);
      } catch {
        await api.put(`/empleados/${empleadoEditando.id}`, payload);
      }

      await cargarDatos();
      setEmpleadoEditando(null);
      mostrarAviso(
        "Empleado actualizado",
        `Se guardaron los cambios de ${nombreTrim}.`,
      );
      if (onActualizado) onActualizado();
    } catch (err) {
      console.error("Error editando empleado:", err);
      const msg =
        err.response?.data?.error || "No se pudieron guardar los cambios.";
      setErrorEditarEmpleado(msg);
      mostrarAviso("Error al editar", msg, "error");
    } finally {
      setGuardandoEdicion(false);
    }
  };

  const handlePrepararPago = (e) => {
    e.preventDefault();
    setErrorPago("");

    if (!empleadoSeleccionado) {
      setErrorPago("Seleccioná un empleado.");
      return;
    }
    if (!fechaPago) {
      setErrorPago("Indicá la fecha del pago.");
      return;
    }

    const montoNum = Number(montoPago);
    if (!montoPago || Number.isNaN(montoNum) || montoNum <= 0) {
      setErrorPago("Ingresá un monto mayor a 0.");
      return;
    }

    setConfirmacionPago({
      empleado_id: Number(empleadoSeleccionado.id),
      empleadoNombre: empleadoSeleccionado.nombre,
      fecha: fechaPago,
      monto: montoNum,
      observacion: observacionPago.trim(),
    });
  };

  const ejecutarPagoConfirmado = async (datosPago) => {
    setGuardandoPago(true);
    try {
      let guardadoOk = false;
      for (const ruta of RUTAS_PAGOS_EMPLEADOS) {
        try {
          await api.post(ruta, {
            empleado_id: Number(datosPago.empleado_id),
            fecha: String(datosPago.fecha).slice(0, 10),
            monto: Number(datosPago.monto),
            observacion: datosPago.observacion || null,
          });
          guardadoOk = true;
          break;
        } catch (err) {
          if (err?.response?.status !== 404) {
            throw err;
          }
        }
      }
      if (!guardadoOk) {
        throw new Error(
          "No se encontró la ruta de pagos de empleados en el servidor (404).",
        );
      }

      setMontoPago("");
      setObservacionPago("");
      setFechaPago(hoyISO());
      await cargarDatos();

      mostrarAviso(
        "Pago registrado",
        `Se registraron ${formatearMoneda(datosPago.monto)} para ${datosPago.empleadoNombre}.`,
      );

      if (onActualizado) onActualizado();
    } catch (err) {
      console.error("Error registrando pago de empleado:", err);
      const msg =
        err.response?.data?.error ||
        err.message ||
        "No se pudo registrar el pago.";
      setErrorPago(msg);
      mostrarAviso("Error al registrar pago", msg, "error");
    } finally {
      setGuardandoPago(false);
    }
  };

  const abrirDetalleDeEmpleado = () => {
    if (empleadoSeleccionado?.pagos?.length > 0) {
      const dtUltima = parseFechaLocal(empleadoSeleccionado.pagos[0].fecha);
      if (dtUltima) {
        setFechaCalendario(
          new Date(dtUltima.getFullYear(), dtUltima.getMonth(), 1),
        );
      }
    } else {
      setFechaCalendario(new Date());
    }
    setModalDetalleEmpleado(true);
  };

  const cambiarMesCalendario = (delta) => {
    if (delta < 0 && !puedeIrMesAnterior) return;
    setFechaCalendario((prev) => {
      const candidato = new Date(
        prev.getFullYear(),
        prev.getMonth() + delta,
        1,
      );
      if (mesInicioEmpleado) {
        const minFecha = new Date(
          mesInicioEmpleado.year,
          mesInicioEmpleado.monthIndex,
          1,
        );
        if (candidato < minFecha) return minFecha;
      }
      return candidato;
    });
  };

  const hoyIsoStr = hoyISO();
  const esSueldoSemanalDetalle = empleadoSeleccionado?.estadoNum === 2;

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
        {/* COLUMNA IZQUIERDA */}
        <div style={styles.panel}>
          <div style={styles.panelHeader}>
            <div>
              <h2 style={styles.panelTitle}>
                Empleados ({empleadosVisibles.length})
              </h2>
              <label
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "6px",
                  marginTop: "6px",
                  fontSize: "0.82rem",
                  fontWeight: "700",
                  color: "#334155",
                  cursor: "pointer",
                }}
              >
                <input
                  type="checkbox"
                  checked={verEmpleadosActivos}
                  onChange={(e) => setVerEmpleadosActivos(e.target.checked)}
                />
                <span>ver empleados activos</span>
              </label>
            </div>

            <button
              type="button"
              onClick={() => {
                setErrorNuevoEmpleado("");
                setNuevoNombre("");
                setNuevoTelefono("");
                setTipoSueldoNuevo("eventual");
                setNuevoSueldoSemanal("");
                setModalNuevoEmpleado(true);
              }}
              style={styles.btnPrimary}
            >
              + Nuevo empleado
            </button>
          </div>

          {empleadosVisibles.length === 0 ? (
            <div
              style={{
                padding: "20px",
                textAlign: "center",
                backgroundColor: "#f8fafc",
                borderRadius: "10px",
                color: "#64748b",
                fontSize: "0.88rem",
              }}
            >
              No hay empleados para mostrar.
            </div>
          ) : (
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                gap: "9px",
                maxHeight: "480px",
                overflowY: "auto",
                paddingRight: "2px",
              }}
            >
              {empleadosVisibles.map((emp) => {
                const seleccionada =
                  Number(empleadoSeleccionadoId) === Number(emp.id);
                const av = estiloAvatar(emp.id ?? emp._idx);

                return (
                  <button
                    key={emp.id}
                    type="button"
                    onClick={() => handleSeleccionarEmpleado(emp.id)}
                    style={styles.credencialCard(seleccionada, emp.estadoNum)}
                  >
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: "11px",
                        minWidth: 0,
                      }}
                    >
                      <div style={styles.avatarBadge(av)}>
                        {obtenerIniciales(emp.nombre)}
                      </div>

                      <div style={{ minWidth: 0 }}>
                        <div
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: "8px",
                            flexWrap: "wrap",
                          }}
                        >
                          <span
                            style={{
                              fontWeight: "800",
                              fontSize: "0.94rem",
                              color: "#0f172a",
                            }}
                          >
                            {emp.nombre}
                          </span>
                          <span style={styles.pillModalidad(emp.estadoNum)}>
                            {etiquetaModalidadLista(emp.estadoNum)}
                          </span>
                        </div>

                        <div
                          style={{
                            fontSize: "0.78rem",
                            color: "#64748b",
                            marginTop: "3px",
                          }}
                        >
                          Tel: {emp.telefono || "Sin teléfono"}
                          {emp.estadoNum === 2 &&
                            ` · Semanal: ${formatearMoneda(emp.sueldoSemanal)}`}
                          {" · Alta: "}
                          {formatearFechaCorta(emp.creado_en)}
                        </div>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* COLUMNA DERECHA */}
        <div style={styles.panel}>
          <div style={styles.panelHeader}>
            <h2 style={styles.panelTitle}>
              {empleadoSeleccionado
                ? empleadoSeleccionado.nombre
                : "Detalle de Empleado"}
            </h2>

            {empleadoSeleccionado && (
              <button
                type="button"
                onClick={abrirDetalleDeEmpleado}
                style={styles.btnVerDetalle}
              >
                <IconoDetalle />
                <span>Ver detalle</span>
              </button>
            )}
          </div>

          {!empleadoSeleccionado ? (
            <div
              style={{
                padding: "32px 18px",
                textAlign: "center",
                backgroundColor: "#f8fafc",
                borderRadius: "10px",
                border: "1px dashed #cbd5e1",
                color: "#64748b",
                fontSize: "0.9rem",
              }}
            >
              Seleccioná un empleado de la lista para ver sus datos, editarlo o
              registrarle un pago.
            </div>
          ) : (
            <>
              <div style={styles.fichaHeader}>
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: "11px",
                    minWidth: 0,
                  }}
                >
                  <div
                    style={styles.avatarBadge(
                      estiloAvatar(empleadoSeleccionado.id),
                    )}
                  >
                    {obtenerIniciales(empleadoSeleccionado.nombre)}
                  </div>
                  <div style={{ minWidth: 0 }}>
                    <div
                      style={{
                        fontWeight: "900",
                        fontSize: "1rem",
                        color: "#0f172a",
                      }}
                    >
                      {empleadoSeleccionado.nombre}
                    </div>
                    <div
                      style={{
                        fontSize: "0.82rem",
                        color: "#475569",
                        marginTop: "2px",
                      }}
                    >
                      Tel:{" "}
                      <strong>
                        {empleadoSeleccionado.telefono || "No registrado"}
                      </strong>
                      {empleadoSeleccionado.estadoNum === 2 && (
                        <>
                          {" · "}Semanal:{" "}
                          <strong style={{ color: "#5b21b6" }}>
                            {formatearMoneda(
                              empleadoSeleccionado.sueldoSemanal,
                            )}
                          </strong>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => abrirModalEditarEmpleado(empleadoSeleccionado)}
                  style={styles.btnEditarDiscreto}
                  title="Editar empleado"
                >
                  <IconoLapiz size={14} />
                  <span>Editar</span>
                </button>
              </div>

              <form onSubmit={handlePrepararPago} style={styles.section}>
                <div
                  style={{
                    fontWeight: "800",
                    fontSize: "0.94rem",
                    color: "#0f172a",
                    marginBottom: "10px",
                  }}
                >
                  Registrar Nuevo Pago
                </div>

                {errorPago && <div style={styles.alertaError}>{errorPago}</div>}

                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))",
                    gap: "10px",
                    marginBottom: "10px",
                  }}
                >
                  <div>
                    <label style={styles.label}>Fecha *</label>
                    <input
                      type="date"
                      value={fechaPago}
                      onChange={(e) => setFechaPago(e.target.value)}
                      style={styles.input}
                    />
                  </div>

                  <div>
                    <label style={styles.label}>Monto *</label>
                    <input
                      type="number"
                      step="0.01"
                      inputMode="decimal"
                      placeholder="0"
                      value={montoPago}
                      onChange={(e) => setMontoPago(e.target.value)}
                      style={styles.input}
                    />
                  </div>
                </div>

                <div style={{ marginBottom: "12px" }}>
                  <label style={styles.label}>Observación (opcional)</label>
                  <input
                    type="text"
                    placeholder="Ej: Adelanto, quincena, viáticos..."
                    value={observacionPago}
                    onChange={(e) => setObservacionPago(e.target.value)}
                    style={styles.input}
                  />
                </div>

                <div style={{ display: "flex", justifyContent: "flex-end" }}>
                  <button
                    type="submit"
                    disabled={guardandoPago}
                    style={{
                      ...styles.btnSuccess,
                      opacity: guardandoPago ? 0.65 : 1,
                    }}
                  >
                    {guardandoPago ? "Guardando..." : "Registrar pago"}
                  </button>
                </div>
              </form>
            </>
          )}
        </div>
      </div>

      {/* Modal Nuevo Empleado */}
      {modalNuevoEmpleado &&
        createPortal(
          <div style={styles.modalOverlay}>
            <div style={styles.modalCard}>
              <button
                type="button"
                onClick={() => setModalNuevoEmpleado(false)}
                style={styles.btnCloseX}
              >
                ✕
              </button>

              <h3
                style={{
                  margin: "0 0 14px",
                  fontSize: "1.15rem",
                  fontWeight: "800",
                }}
              >
                Nuevo Empleado
              </h3>

              {errorNuevoEmpleado && (
                <div style={styles.alertaError}>{errorNuevoEmpleado}</div>
              )}

              <form onSubmit={handleCrearEmpleado}>
                <div style={{ marginBottom: "12px" }}>
                  <label style={styles.label}>Nombre completo *</label>
                  <input
                    type="text"
                    placeholder="Ej: Martín Gómez"
                    value={nuevoNombre}
                    onChange={(e) => setNuevoNombre(e.target.value)}
                    style={styles.input}
                  />
                </div>

                <div style={{ marginBottom: "12px" }}>
                  <label style={styles.label}>Teléfono</label>
                  <input
                    type="text"
                    inputMode="numeric"
                    placeholder="Ej: 2266401234"
                    value={nuevoTelefono}
                    onChange={(e) => setNuevoTelefono(e.target.value)}
                    style={styles.input}
                  />
                </div>

                <div
                  style={{
                    padding: "10px 12px",
                    borderRadius: "9px",
                    backgroundColor: "#f8fafc",
                    border: "1px solid #e2e8f0",
                    marginBottom: "12px",
                    display: "flex",
                    flexDirection: "column",
                    gap: "8px",
                  }}
                >
                  <label
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: "8px",
                      fontSize: "0.86rem",
                      fontWeight: "700",
                      color: "#0f172a",
                      cursor: "pointer",
                    }}
                  >
                    <input
                      type="radio"
                      name="tipoSueldoNuevo"
                      checked={tipoSueldoNuevo === "eventual"}
                      onChange={() => setTipoSueldoNuevo("eventual")}
                    />
                    <span>Por trabajo / eventual</span>
                  </label>

                  <label
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: "8px",
                      fontSize: "0.86rem",
                      fontWeight: "700",
                      color: "#5b21b6",
                      cursor: "pointer",
                    }}
                  >
                    <input
                      type="radio"
                      name="tipoSueldoNuevo"
                      checked={tipoSueldoNuevo === "semanal"}
                      onChange={() => setTipoSueldoNuevo("semanal")}
                    />
                    <span>Sueldo semanal</span>
                  </label>
                </div>

                {tipoSueldoNuevo === "semanal" && (
                  <div style={{ marginBottom: "16px" }}>
                    <label style={styles.label}>Sueldo semanal *</label>
                    <input
                      type="number"
                      step="0.01"
                      inputMode="decimal"
                      placeholder="Ej: 150000"
                      value={nuevoSueldoSemanal}
                      onChange={(e) => setNuevoSueldoSemanal(e.target.value)}
                      style={styles.input}
                    />
                  </div>
                )}

                <div
                  style={{
                    display: "flex",
                    justifyContent: "flex-end",
                    gap: "8px",
                  }}
                >
                  <button
                    type="button"
                    onClick={() => setModalNuevoEmpleado(false)}
                    style={styles.btnSecondary(false)}
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={creandoEmpleado}
                    style={{
                      ...styles.btnPrimary,
                      opacity: creandoEmpleado ? 0.65 : 1,
                    }}
                  >
                    {creandoEmpleado ? "Guardando..." : "Crear empleado"}
                  </button>
                </div>
              </form>
            </div>
          </div>,
          document.body,
        )}

      {/* Modal Editar Empleado */}
      {empleadoEditando &&
        createPortal(
          <div style={styles.modalOverlay}>
            <div style={styles.modalCard}>
              <button
                type="button"
                onClick={() => setEmpleadoEditando(null)}
                style={styles.btnCloseX}
              >
                ✕
              </button>

              <h3
                style={{
                  margin: "0 0 14px",
                  fontSize: "1.15rem",
                  fontWeight: "800",
                }}
              >
                Editar Empleado
              </h3>

              {errorEditarEmpleado && (
                <div style={styles.alertaError}>{errorEditarEmpleado}</div>
              )}

              <form onSubmit={handleGuardarEdicionEmpleado}>
                <div style={{ marginBottom: "12px" }}>
                  <label style={styles.label}>Nombre completo *</label>
                  <input
                    type="text"
                    value={editNombre}
                    onChange={(e) => setEditNombre(e.target.value)}
                    style={styles.input}
                  />
                </div>

                <div style={{ marginBottom: "12px" }}>
                  <label style={styles.label}>Teléfono</label>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={editTelefono}
                    onChange={(e) => setEditTelefono(e.target.value)}
                    style={styles.input}
                  />
                </div>

                <div style={{ marginBottom: "12px" }}>
                  <label style={styles.label}>Modalidad</label>
                  <select
                    value={editActivo}
                    onChange={(e) => setEditActivo(e.target.value)}
                    style={styles.select}
                  >
                    <option value="1">Por trabajo / eventual</option>
                    <option value="2">Sueldo semanal</option>
                    <option value="0">Inactivo</option>
                  </select>
                </div>

                {Number(editActivo) === 2 && (
                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns:
                        "repeat(auto-fit, minmax(160px, 1fr))",
                      gap: "10px",
                      marginBottom: "16px",
                    }}
                  >
                    <div>
                      <label style={styles.label}>Sueldo semanal *</label>
                      <input
                        type="number"
                        step="0.01"
                        inputMode="decimal"
                        value={editSueldoSemanal}
                        onChange={(e) => setEditSueldoSemanal(e.target.value)}
                        style={styles.input}
                      />
                    </div>

                    <div>
                      <label style={styles.label}>Vigente desde</label>
                      <input
                        type="date"
                        value={editVigenteDesde}
                        onChange={(e) => setEditVigenteDesde(e.target.value)}
                        style={styles.input}
                      />
                    </div>
                  </div>
                )}

                <div
                  style={{
                    display: "flex",
                    justifyContent: "flex-end",
                    gap: "8px",
                  }}
                >
                  <button
                    type="button"
                    onClick={() => setEmpleadoEditando(null)}
                    style={styles.btnSecondary(false)}
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={guardandoEdicion}
                    style={{
                      ...styles.btnPrimary,
                      opacity: guardandoEdicion ? 0.65 : 1,
                    }}
                  >
                    {guardandoEdicion ? "Guardando..." : "Guardar cambios"}
                  </button>
                </div>
              </form>
            </div>
          </div>,
          document.body,
        )}

      {/* Modal Ver Detalle */}
      {modalDetalleEmpleado &&
        empleadoSeleccionado &&
        createPortal(
          <div style={styles.modalOverlay}>
            <div style={styles.modalDetalleGrande}>
              <button
                type="button"
                onClick={() => setModalDetalleEmpleado(false)}
                style={styles.btnCloseX}
              >
                ✕
              </button>

              <h3
                style={{
                  margin: "0 0 14px",
                  fontSize: "1.2rem",
                  fontWeight: "800",
                }}
              >
                {empleadoSeleccionado.nombre}
              </h3>

              <div style={styles.calendarHeaderNav}>
                <button
                  type="button"
                  disabled={!puedeIrMesAnterior}
                  onClick={() => cambiarMesCalendario(-1)}
                  style={styles.btnSecondary(!puedeIrMesAnterior)}
                >
                  ◀ Mes anterior
                </button>
                <h4
                  style={{
                    margin: 0,
                    fontSize: "1.05rem",
                    fontWeight: "800",
                    color: "#0f172a",
                    textTransform: "capitalize",
                  }}
                >
                  {fechaCalendario.toLocaleDateString("es-AR", {
                    month: "long",
                    year: "numeric",
                  })}
                </h4>
                <button
                  type="button"
                  onClick={() => cambiarMesCalendario(1)}
                  style={styles.btnSecondary(false)}
                >
                  Mes siguiente ▶
                </button>
              </div>

              <div style={{ overflowX: "auto", marginBottom: "18px" }}>
                <table
                  style={{
                    ...styles.calendarTable,
                    minWidth: esSueldoSemanalDetalle ? "840px" : "740px",
                  }}
                >
                  <thead>
                    <tr>
                      {esSueldoSemanalDetalle && (
                        <th
                          style={{
                            ...styles.calendarTh,
                            backgroundColor: "#ede9fe",
                            color: "#5b21b6",
                            width: "120px",
                          }}
                        >
                          Sueldo semanal
                        </th>
                      )}
                      {[
                        "Lunes",
                        "Martes",
                        "Miércoles",
                        "Jueves",
                        "Viernes",
                        "Sábado",
                        "Domingo",
                      ].map((dia) => (
                        <th key={dia} style={styles.calendarTh}>
                          {dia}
                        </th>
                      ))}
                      <th
                        style={{
                          ...styles.calendarTh,
                          backgroundColor: "#dcfce7",
                          color: "#166534",
                          width: "125px",
                        }}
                      >
                        Total de la semana
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {datosCalendario.semanas.length === 0 ? (
                      <tr>
                        <td
                          colSpan={esSueldoSemanalDetalle ? 9 : 8}
                          style={{
                            border: "1px solid #cbd5e1",
                            padding: "20px",
                            textAlign: "center",
                            color: "#64748b",
                            fontSize: "0.86rem",
                          }}
                        >
                          No hay semanas iniciadas en este mes.
                        </td>
                      </tr>
                    ) : (
                      datosCalendario.semanas.map((sem) => (
                        <tr key={sem.clave}>
                          {esSueldoSemanalDetalle && (
                            <td
                              style={{
                                border: "1px solid #cbd5e1",
                                padding: "8px",
                                backgroundColor: "#f5f3ff",
                                color: "#4c1d95",
                                fontWeight: "800",
                                fontSize: "0.82rem",
                                textAlign: "center",
                                verticalAlign: "middle",
                              }}
                            >
                              {formatearMoneda(sem.sueldoSemana)}
                            </td>
                          )}

                          {sem.dias.map((celda) => {
                            const esHoy = celda.iso === hoyIsoStr;
                            const tienePago = celda.montoDia > 0;
                            const cellStyle = esHoy
                              ? styles.calendarCellToday
                              : styles.calendarCell;

                            return (
                              <td key={celda.iso} style={cellStyle}>
                                <div
                                  style={{
                                    fontSize: "0.8rem",
                                    fontWeight: "700",
                                    marginBottom: "4px",
                                    color: celda.esMesActual
                                      ? "#0f172a"
                                      : "#64748b",
                                  }}
                                >
                                  {celda.diaNumero}/{celda.mesNumero}
                                </div>
                                {tienePago && (
                                  <div
                                    style={{
                                      backgroundColor: "#dcfce7",
                                      border: "1px solid #86efac",
                                      color: "#166534",
                                      borderRadius: "6px",
                                      padding: "4px 6px",
                                      textAlign: "center",
                                    }}
                                  >
                                    <div
                                      style={{
                                        fontSize: "0.78rem",
                                        fontWeight: "800",
                                      }}
                                    >
                                      {formatearMoneda(celda.montoDia)}
                                    </div>
                                    {celda.observacionDia && (
                                      <div
                                        title={celda.observacionDia}
                                        style={{
                                          fontSize: "0.69rem",
                                          fontWeight: "600",
                                          color: "#14532d",
                                          marginTop: "2px",
                                          overflow: "hidden",
                                          textOverflow: "ellipsis",
                                          whiteSpace: "nowrap",
                                        }}
                                      >
                                        {celda.observacionDia}
                                      </div>
                                    )}
                                  </div>
                                )}
                              </td>
                            );
                          })}

                          <td
                            style={{
                              border: "1px solid #cbd5e1",
                              padding: "8px",
                              backgroundColor:
                                sem.totalSemana > 0 ? "#f0fdf4" : "#f8fafc",
                              color:
                                sem.totalSemana > 0 ? "#15803d" : "#64748b",
                              fontWeight: "900",
                              fontSize: "0.84rem",
                              textAlign: "center",
                              verticalAlign: "middle",
                            }}
                          >
                            {formatearMoneda(sem.totalSemana)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              {datosCalendario.resumenMesVisible && (
                <div
                  style={{
                    padding: "14px 16px",
                    borderRadius: "10px",
                    backgroundColor: "#f8fafc",
                    border: "1px solid #cbd5e1",
                    marginBottom: "16px",
                  }}
                >
                  <div
                    style={{
                      fontWeight: "800",
                      fontSize: "0.94rem",
                      color: "#0f172a",
                      marginBottom: "6px",
                    }}
                  >
                    Resumen de {datosCalendario.resumenMesVisible.nombreMes}
                  </div>

                  {esSueldoSemanalDetalle ? (
                    <div
                      style={{
                        display: "flex",
                        gap: "24px",
                        flexWrap: "wrap",
                        fontSize: "0.88rem",
                      }}
                    >
                      <div>
                        Total que le correspondía al mes (
                        {datosCalendario.resumenMesVisible.cantidadSemanas}{" "}
                        {datosCalendario.resumenMesVisible.cantidadSemanas === 1
                          ? "semana"
                          : "semanas"}
                        ):{" "}
                        <strong>
                          {formatearMoneda(
                            datosCalendario.resumenMesVisible
                              .totalCorrespondiente,
                          )}
                        </strong>
                      </div>
                      <div style={{ color: "#15803d", fontWeight: "800" }}>
                        Total cobrado:{" "}
                        {formatearMoneda(
                          datosCalendario.resumenMesVisible.totalCobrado,
                        )}
                      </div>
                    </div>
                  ) : (
                    <div style={{ fontSize: "0.88rem" }}>
                      Total del mes:{" "}
                      <strong style={{ color: "#15803d" }}>
                        {formatearMoneda(
                          datosCalendario.resumenMesVisible.totalCobrado,
                        )}
                      </strong>
                    </div>
                  )}
                </div>
              )}

              <div style={{ display: "flex", justifyContent: "flex-end" }}>
                <button
                  type="button"
                  onClick={() => setModalDetalleEmpleado(false)}
                  style={styles.btnSecondary(false)}
                >
                  Cerrar
                </button>
              </div>
            </div>
          </div>,
          document.body,
        )}

      {/* Modal Confirmación antes de registrar pago */}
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
                ¿Confirmar este pago?
              </h3>

              <div
                style={{
                  border: "1px solid #e2e8f0",
                  borderRadius: "10px",
                  padding: "12px 14px",
                  backgroundColor: "#f8fafc",
                  fontSize: "0.86rem",
                  margin: "12px 0 16px",
                  display: "flex",
                  flexDirection: "column",
                  gap: "6px",
                }}
              >
                <div>
                  <strong>Empleado:</strong> {confirmacionPago.empleadoNombre}
                </div>
                <div>
                  <strong>Fecha:</strong>{" "}
                  {formatearFechaCorta(confirmacionPago.fecha)}
                </div>
                <div>
                  <strong>Monto:</strong>{" "}
                  <span style={{ color: "#15803d", fontWeight: "900" }}>
                    {formatearMoneda(confirmacionPago.monto)}
                  </span>
                </div>
                {confirmacionPago.observacion && (
                  <div>
                    <strong>Observación:</strong> {confirmacionPago.observacion}
                  </div>
                )}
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
                  onClick={() => setConfirmacionPago(null)}
                  style={styles.btnSecondary(false)}
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={guardandoPago}
                  onClick={async () => {
                    const datos = confirmacionPago;
                    setConfirmacionPago(null);
                    await ejecutarPagoConfirmado(datos);
                  }}
                  style={styles.btnSuccess}
                >
                  Sí, registrar pago
                </button>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}
