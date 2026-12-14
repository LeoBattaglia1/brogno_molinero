import { useEffect, useState, useCallback, useMemo } from "react";
import "./App.css";
import api from "./api/api";
import AgregarTrabajo from "./modules/AgregarTrabajo";
import Clientes from "./modules/Clientes";
import Presupuestos from "./modules/Presupuestos";
import PagosCheques from "./modules/PagosCheques";
import Empleados from "./modules/Empleados";
import Turnos from "./modules/Turnos";
import Resumen from "./modules/Resumen";
import Estadisticas from "./modules/Estadisticas";

const SECCIONES = [
  { id: "inicio", label: "Inicio" },
  { id: "agregar-trabajo", label: "Agregar trabajo" },
  { id: "clientes", label: "Clientes" },
  { id: "presupuestos", label: "Presupuestos" },
  { id: "pagos-cheques", label: "Pagos y Cheques" },
  { id: "empleados", label: "Empleados" },
  { id: "turnos", label: "Turnos" },
  { id: "resumen", label: "Resumen" },
  { id: "estadisticas", label: "Estadísticas" },
];

const MODULOS = {
  "agregar-trabajo": AgregarTrabajo,
  clientes: Clientes,
  presupuestos: Presupuestos,
  "pagos-cheques": PagosCheques,
  empleados: Empleados,
  turnos: Turnos,
  resumen: Resumen,
  estadisticas: Estadisticas,
};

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

function formatearFechaCorta(isoStr) {
  const dt = parseFechaLocal(isoStr);
  if (!dt) return "—";
  const d = String(dt.getDate()).padStart(2, "0");
  const m = String(dt.getMonth() + 1).padStart(2, "0");
  const y = dt.getFullYear();
  return `${d}/${m}/${y}`;
}

function formatearFechaHoraGuardado(isoOrDate) {
  if (!isoOrDate) return "Aún no se realizó ningún guardado exitoso.";
  const dt = new Date(isoOrDate);
  if (Number.isNaN(dt.getTime())) return String(isoOrDate);
  const fecha = dt.toLocaleDateString("es-AR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
  const hora = dt.toLocaleTimeString("es-AR", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
  return `Último guardado exitoso: ${fecha} a las ${hora}`;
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

function formatearDiasTexto(dias) {
  if (dias === 0) return "hoy";
  if (dias === 1) return "1 día";
  return `${dias} días`;
}

function evaluarAlertaCheque(cheque) {
  const estado = String(cheque.estado || "pendiente").toLowerCase();
  if (estado !== "pendiente") {
    return null;
  }

  const rawFecha = cheque.fecha_cobro || cheque.fecha_vencimiento;
  const fechaCobro = parseFechaLocal(rawFecha);
  if (!fechaCobro) return null;

  const hoy = parseFechaLocal(hoyISO());
  const msPorDia = 1000 * 60 * 60 * 24;
  const diasHastaCobro = Math.round((fechaCobro - hoy) / msPorDia);

  if (diasHastaCobro > 3) {
    return null;
  }

  if (diasHastaCobro > 0) {
    return {
      etapa: "proximo",
      mensaje: `Vence en ${diasHastaCobro} ${diasHastaCobro === 1 ? "día" : "días"} (${formatearFechaCorta(rawFecha)})`,
    };
  }

  if (diasHastaCobro === 0) {
    return {
      etapa: "listo_depositar",
      mensaje: `Vence hoy (${formatearFechaCorta(rawFecha)})`,
    };
  }

  return {
    etapa: "listo_depositar",
    mensaje: `Habilitado desde el ${formatearFechaCorta(rawFecha)}`,
  };
}

function estiloBotonNeumorphism({
  bg = "#eef2f6",
  color = "#1e293b",
  shadowDark = "rgba(163, 177, 198, 0.75)",
  shadowLight = "rgba(255, 255, 255, 0.9)",
  disabled = false,
} = {}) {
  return {
    padding: "7px 14px",
    borderRadius: "12px",
    border: "1px solid rgba(255, 255, 255, 0.65)",
    background: bg,
    color,
    fontWeight: "700",
    fontSize: "0.78rem",
    cursor: disabled ? "not-allowed" : "pointer",
    opacity: disabled ? 0.65 : 1,
    boxShadow: `4px 4px 9px ${shadowDark}, -4px -4px 9px ${shadowLight}`,
    transition: "transform 0.14s ease, box-shadow 0.14s ease",
    whiteSpace: "nowrap",
  };
}

export default function App() {
  const [seccionActiva, setSeccionActiva] = useState("inicio");
  const [ahora, setAhora] = useState(() => new Date());

  const [cheques, setCheques] = useState([]);
  const [turnos, setTurnos] = useState([]);
  const [clientes, setClientes] = useState([]);
  const [procesandoChequeId, setProcesandoChequeId] = useState(null);
  const [confirmacionCheque, setConfirmacionCheque] = useState(null);

  const [guardandoRespaldo, setGuardandoRespaldo] = useState(false);
  const [ultimoGuardadoISO, setUltimoGuardadoISO] = useState(() => {
    try {
      return localStorage.getItem("ultimo_guardado_bd_iso") || null;
    } catch {
      return null;
    }
  });

  useEffect(() => {
    const timer = setInterval(() => setAhora(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    let cancelado = false;
    api
      .get("/backup/ultimo")
      .then((res) => {
        if (cancelado) return;
        const iso = res?.data?.ultimoRespaldo?.fechaExitoISO;
        if (iso) {
          setUltimoGuardadoISO(iso);
          try {
            localStorage.setItem("ultimo_guardado_bd_iso", iso);
          } catch {
            // Ignorar storage no disponible
          }
        }
      })
      .catch(() => {});
    return () => {
      cancelado = true;
    };
  }, []);

  const cargarDatosAlertas = useCallback(async () => {
    try {
      const [resCheq, resTurnos, resCli] = await Promise.all([
        api.get("/cheques").catch(() => ({ data: [] })),
        api.get("/turnos").catch(() => ({ data: [] })),
        api.get("/clientes").catch(() => ({ data: [] })),
      ]);
      setCheques(Array.isArray(resCheq.data) ? resCheq.data : []);
      setTurnos(Array.isArray(resTurnos.data) ? resTurnos.data : []);
      setClientes(Array.isArray(resCli.data) ? resCli.data : []);
    } catch (err) {
      console.error("Error cargando alertas en Inicio:", err);
    }
  }, []);

  useEffect(() => {
    if (seccionActiva !== "inicio") return;

    let cancelado = false;

    async function cargar() {
      try {
        const [resCheq, resTurnos, resCli] = await Promise.all([
          api.get("/cheques").catch(() => ({ data: [] })),
          api.get("/turnos").catch(() => ({ data: [] })),
          api.get("/clientes").catch(() => ({ data: [] })),
        ]);
        if (cancelado) return;
        setCheques(Array.isArray(resCheq.data) ? resCheq.data : []);
        setTurnos(Array.isArray(resTurnos.data) ? resTurnos.data : []);
        setClientes(Array.isArray(resCli.data) ? resCli.data : []);
      } catch (err) {
        if (!cancelado) {
          console.error("Error cargando alertas en Inicio:", err);
        }
      }
    }

    cargar();

    return () => {
      cancelado = true;
    };
  }, [seccionActiva]);

  const alertasCheques = useMemo(() => {
    const mapaCli = new Map(clientes.map((c) => [Number(c.id), c.nombre]));
    return cheques
      .filter(
        (ch) => String(ch.estado || "pendiente").toLowerCase() === "pendiente",
      )
      .map((ch) => {
        const alerta = evaluarAlertaCheque(ch);
        if (!alerta) return null;
        return {
          ...ch,
          clienteNombre:
            ch.cliente_nombre ||
            mapaCli.get(Number(ch.cliente_id)) ||
            `Cliente #${ch.cliente_id}`,
          alerta,
        };
      })
      .filter(Boolean);
  }, [cheques, clientes]);

  const turnosProximos = useMemo(() => {
    const hoy = parseFechaLocal(hoyISO());
    const msPorDia = 1000 * 60 * 60 * 24;
    const mapaCli = new Map(clientes.map((c) => [Number(c.id), c.nombre]));

    return turnos
      .map((t) => {
        const fechaTurno = parseFechaLocal(t.fecha_hora || t.fecha);
        if (!fechaTurno || !hoy) return null;
        const diasHastaTurno = Math.round((fechaTurno - hoy) / msPorDia);
        if (diasHastaTurno < 0 || diasHastaTurno > 2) return null;
        return {
          ...t,
          diasHastaTurno,
          clienteNombre:
            t.cliente_nombre ||
            mapaCli.get(Number(t.cliente_id)) ||
            `Cliente #${t.cliente_id}`,
        };
      })
      .filter(Boolean)
      .sort((a, b) => a.diasHastaTurno - b.diasHastaTurno);
  }, [turnos, clientes]);

  const handleCambiarEstadoCheque = async (chequeObj, nuevoEstado) => {
    setProcesandoChequeId(chequeObj.id);
    try {
      const fechaVencLimpia = chequeObj.fecha_vencimiento
        ? String(chequeObj.fecha_vencimiento).slice(0, 10)
        : chequeObj.fecha_cobro
          ? String(chequeObj.fecha_cobro).slice(0, 10)
          : null;

      const fechaResolucionNueva = nuevoEstado === "cobrado" ? hoyISO() : null;

      try {
        await api.patch(`/cheques/${chequeObj.id}`, {
          estado: nuevoEstado,
          fecha_resolucion: fechaResolucionNueva,
        });
      } catch {
        await api.put(`/cheques/${chequeObj.id}`, {
          pago_id: chequeObj.pago_id ?? null,
          cliente_id: chequeObj.cliente_id,
          numero_cheque: chequeObj.numero_cheque,
          banco: chequeObj.banco,
          monto: chequeObj.monto,
          fecha_vencimiento: fechaVencLimpia,
          fecha_resolucion: fechaResolucionNueva,
          estado: nuevoEstado,
        });
      }

      setCheques((prev) =>
        prev.map((c) =>
          Number(c.id) === Number(chequeObj.id)
            ? {
                ...c,
                estado: nuevoEstado,
                fecha_resolucion: fechaResolucionNueva,
              }
            : c,
        ),
      );
    } catch (err) {
      console.error("Error actualizando estado de cheque:", err);
    } finally {
      setProcesandoChequeId(null);
    }
  };

  const solicitarConfirmacionEstado = (chequeObj, nuevoEstado) => {
    setConfirmacionCheque({ cheque: chequeObj, nuevoEstado });
  };

  const confirmarCambioEstadoCheque = async () => {
    if (!confirmacionCheque) return;
    const { cheque, nuevoEstado } = confirmacionCheque;
    setConfirmacionCheque(null);
    await handleCambiarEstadoCheque(cheque, nuevoEstado);
  };

  const horaFormateada = ahora.toLocaleTimeString("es-AR", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });

  const fechaFormateada = ahora.toLocaleDateString("es-AR", {
    weekday: "long",
    day: "numeric",
    month: "long",
  });

  const handleGuardarBD = async () => {
    setGuardandoRespaldo(true);
    try {
      const res = await api.post("/backup");
      const data = res?.data || {};
      if (data.success) {
        const iso = data.fechaExitoISO || new Date().toISOString();
        setUltimoGuardadoISO(iso);
        try {
          localStorage.setItem("ultimo_guardado_bd_iso", iso);
        } catch {
          // Ignorar storage no disponible
        }
      }
    } catch {
      // Error manejado silenciosamente en la UI del botón
    } finally {
      setGuardandoRespaldo(false);
    }
  };

  const ModuloActual = MODULOS[seccionActiva];
  const primerTurno = turnosProximos[0] || null;

  return (
    <div
      className="app-shell"
      style={{
        display: "flex",
        alignItems: "flex-start",
        minHeight: "100vh",
      }}
    >
      <aside
        className="sidebar"
        style={{
          height: "100vh",
          position: "sticky",
          top: 0,
          overflowY: "auto",
          flexShrink: 0,
          boxSizing: "border-box",
          display: "flex",
          flexDirection: "column",
          gap: "12px",
        }}
      >
        <div className="reloj-card">
          <div className="reloj-hora">{horaFormateada}</div>
          <div className="reloj-fecha">{fechaFormateada}</div>
        </div>

        <nav
          style={{
            display: "flex",
            flexDirection: "column",
            gap: "5px",
            flex: 1,
          }}
        >
          {SECCIONES.map((sec) => {
            const activa = seccionActiva === sec.id;
            return (
              <button
                key={sec.id}
                onClick={() => setSeccionActiva(sec.id)}
                className={`nav-btn ${activa ? "activa" : ""}`}
              >
                {sec.label}
              </button>
            );
          })}

          <div
            style={{
              marginTop: "auto",
              paddingTop: "10px",
              display: "flex",
              flexDirection: "column",
              gap: "6px",
            }}
          >
            <hr
              style={{
                width: "100%",
                border: "none",
                borderTop: "1px solid rgba(148, 163, 184, 0.35)",
                margin: "0 0 6px 0",
              }}
            />

            <button
              type="button"
              disabled={guardandoRespaldo}
              onClick={handleGuardarBD}
              className="guardar-btn"
              style={{ opacity: guardandoRespaldo ? 0.65 : 1 }}
            >
              {guardandoRespaldo ? "Guardando..." : "Guardar"}
            </button>

            <p
              style={{
                margin: 0,
                fontSize: "0.75rem",
                lineHeight: 1.35,
                color: "#cbd5e1",
              }}
            >
              {formatearFechaHoraGuardado(ultimoGuardadoISO)}
            </p>
          </div>
        </nav>
      </aside>

      <main
        className="main-content"
        style={{
          flex: 1,
          minWidth: 0,
        }}
      >
        {seccionActiva === "inicio" && (
          <div
            style={{
              columns: "2 340px",
              columnGap: "16px",
              maxWidth: "960px",
            }}
          >
            {primerTurno && (
              <div
                style={{
                  breakInside: "avoid",
                  marginBottom: "16px",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: "14px",
                  padding: "13px 16px",
                  borderRadius: "14px",
                  background: "linear-gradient(145deg, #f6edff, #ead7ff)",
                  border: "1px solid rgba(255, 255, 255, 0.8)",
                  borderLeft: "5px solid #7e22ce",
                  color: "#3b0764",
                  fontSize: "0.84rem",
                  fontWeight: "600",
                  boxShadow:
                    "6px 6px 14px rgba(15, 23, 42, 0.16), -2px -2px 8px rgba(255, 255, 255, 0.55)",
                }}
              >
                <span>
                  {turnosProximos.length === 1
                    ? `Hay un turno próximo en ${formatearDiasTexto(primerTurno.diasHastaTurno)}.`
                    : `Hay ${turnosProximos.length} turnos próximos (el próximo en ${formatearDiasTexto(primerTurno.diasHastaTurno)}).`}
                </span>
                <button
                  type="button"
                  onClick={() => setSeccionActiva("turnos")}
                  style={estiloBotonNeumorphism({
                    bg: "linear-gradient(145deg, #f3e8ff, #e4ccff)",
                    color: "#581c87",
                    shadowDark: "rgba(126, 34, 206, 0.25)",
                    shadowLight: "rgba(255, 255, 255, 0.9)",
                  })}
                >
                  Ir a Turnos →
                </button>
              </div>
            )}

            {alertasCheques.map((item) => {
              const etapa = item.alerta.etapa;
              const esListo = etapa === "listo_depositar";
              const ocupado = procesandoChequeId === item.id;

              const fondoCard = esListo
                ? "linear-gradient(145deg, #e7fded, #d3f7df)"
                : "linear-gradient(145deg, #fff8dc, #fcedb5)";

              const bordeCard = esListo ? "#16a34a" : "#d97706";
              const colorTexto = esListo ? "#14532d" : "#78350f";

              return (
                <div
                  key={item.id}
                  style={{
                    breakInside: "avoid",
                    marginBottom: "16px",
                    background: fondoCard,
                    color: colorTexto,
                    border: "1px solid rgba(255, 255, 255, 0.8)",
                    borderLeft: `5px solid ${bordeCard}`,
                    borderRadius: "14px",
                    padding: "13px 16px",
                    fontSize: "0.83rem",
                    boxShadow:
                      "6px 6px 14px rgba(15, 23, 42, 0.16), -2px -2px 8px rgba(255, 255, 255, 0.55)",
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: "12px",
                      fontWeight: "700",
                    }}
                  >
                    <span>
                      {item.banco} · N° {item.numero_cheque} (
                      {item.clienteNombre})
                    </span>
                    <span style={{ fontWeight: "800", whiteSpace: "nowrap" }}>
                      {formatearMoneda(item.monto)}
                    </span>
                  </div>

                  <div
                    style={{
                      fontSize: "0.79rem",
                      fontWeight: "600",
                      marginTop: "4px",
                    }}
                  >
                    {item.alerta.mensaje}
                  </div>

                  <div
                    style={{
                      display: "flex",
                      flexWrap: "wrap",
                      gap: "10px",
                      marginTop: "11px",
                    }}
                  >
                    {esListo && (
                      <button
                        type="button"
                        disabled={ocupado}
                        onClick={() =>
                          solicitarConfirmacionEstado(item, "cobrado")
                        }
                        style={estiloBotonNeumorphism({
                          bg: "linear-gradient(145deg, #dcfce7, #bbf7d0)",
                          color: "#14532d",
                          shadowDark: "rgba(22, 101, 52, 0.24)",
                          shadowLight: "rgba(255, 255, 255, 0.92)",
                          disabled: ocupado,
                        })}
                      >
                        {ocupado ? "Guardando..." : "Depositar / Cobrar"}
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => setSeccionActiva("pagos-cheques")}
                      style={estiloBotonNeumorphism({
                        bg: esListo
                          ? "linear-gradient(145deg, #ecfdf3, #d1fae5)"
                          : "linear-gradient(145deg, #fef9c3, #fde68a)",
                        color: colorTexto,
                        shadowDark: esListo
                          ? "rgba(22, 101, 52, 0.2)"
                          : "rgba(180, 83, 9, 0.22)",
                        shadowLight: "rgba(255, 255, 255, 0.92)",
                      })}
                    >
                      Ir a Cheques →
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {seccionActiva !== "inicio" && ModuloActual && (
          <div
            style={{
              width: "100%",
              flex: 1,
              minHeight: "calc(100vh - 40px)",
              display: "flex",
              flexDirection: "column",
              background: "rgba(18, 16, 26, 0.72)",
              backdropFilter: "blur(8px)",
              padding: "22px",
              borderRadius: "14px",
              border: "1px solid rgba(255, 255, 255, 0.16)",
              boxSizing: "border-box",
            }}
          >
            <ModuloActual onActualizado={cargarDatosAlertas} />
          </div>
        )}
      </main>

      {confirmacionCheque && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            backgroundColor: "rgba(15, 23, 42, 0.58)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 9999,
            padding: "16px",
          }}
        >
          <div
            style={{
              backgroundColor: "#eef2f6",
              color: "#0f172a",
              borderRadius: "16px",
              padding: "22px 24px",
              maxWidth: "390px",
              width: "100%",
              boxShadow: "0 18px 36px rgba(15, 23, 42, 0.32)",
              textAlign: "center",
            }}
          >
            <h3
              style={{
                margin: "0 0 8px 0",
                fontSize: "1.05rem",
                fontWeight: "800",
                color: "#0f172a",
              }}
            >
              ¿Estás seguro?
            </h3>
            <p
              style={{
                margin: "0 0 18px 0",
                fontSize: "0.88rem",
                color: "#334155",
                lineHeight: 1.4,
              }}
            >
              Vas a marcar el cheque N°{" "}
              <strong>{confirmacionCheque.cheque.numero_cheque}</strong> (
              {confirmacionCheque.cheque.banco}) como <strong>COBRADO</strong>.
            </p>
            <div
              style={{
                display: "flex",
                justifyContent: "center",
                gap: "12px",
              }}
            >
              <button
                type="button"
                onClick={() => setConfirmacionCheque(null)}
                style={estiloBotonNeumorphism({
                  bg: "linear-gradient(145deg, #f8fafc, #e2e8f0)",
                  color: "#1e293b",
                })}
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={confirmarCambioEstadoCheque}
                style={estiloBotonNeumorphism({
                  bg: "linear-gradient(145deg, #dcfce7, #bbf7d0)",
                  color: "#14532d",
                  shadowDark: "rgba(22, 101, 52, 0.25)",
                })}
              >
                Sí, confirmar
              </button>
            </div>
          </div>
        </div>
      )}

      {seccionActiva === "inicio" && (
        <img
          src="/logo-brogno.png"
          alt="Logo LB"
          className="logo-marca"
          onError={(e) => {
            e.currentTarget.style.display = "none";
          }}
        />
      )}
    </div>
  );
}
