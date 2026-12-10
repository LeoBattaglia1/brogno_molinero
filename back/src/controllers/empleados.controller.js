const { pool } = require("../config/db");

function normalizarActivo(valor, porDefecto = 1) {
  if (valor === undefined || valor === null || valor === "") return porDefecto;
  const n = Number(valor);
  if (n === 2) return 2;
  if (n === 1 || valor === true) return 1;
  return 0;
}

function hoyISO() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

async function index(req, res, next) {
  try {
    const soloActivos =
      req.query.activo !== undefined ? Number(req.query.activo) : null;

    let sql =
      "SELECT id, nombre, telefono, activo, sueldo_semanal, creado_en FROM empleados WHERE 1=1";
    const params = [];

    if (soloActivos === 0 || soloActivos === 1 || soloActivos === 2) {
      sql += " AND activo = ?";
      params.push(soloActivos);
    }

    sql += " ORDER BY nombre ASC";

    const [rows] = await pool.query(sql, params);
    res.json(rows);
  } catch (error) {
    next(error);
  }
}

async function show(req, res, next) {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: "ID de empleado inválido" });
    }

    const [rows] = await pool.query(
      "SELECT id, nombre, telefono, activo, sueldo_semanal, creado_en FROM empleados WHERE id = ?",
      [id],
    );

    if (rows.length === 0) {
      return res.status(404).json({ error: "Empleado no encontrado" });
    }

    const [historial] = await pool.query(
      "SELECT id, empleado_id, sueldo_semanal, vigente_desde, creado_en FROM empleado_sueldos WHERE empleado_id = ? ORDER BY vigente_desde ASC, id ASC",
      [id],
    );

    res.json({
      ...rows[0],
      historial_sueldos: historial,
    });
  } catch (error) {
    next(error);
  }
}

async function historialSueldos(req, res, next) {
  try {
    const id = req.params.id ? Number(req.params.id) : null;
    if (id !== null && (!Number.isInteger(id) || id <= 0)) {
      return res.status(400).json({ error: "ID de empleado inválido" });
    }

    if (id) {
      const [rows] = await pool.query(
        "SELECT id, empleado_id, sueldo_semanal, vigente_desde, creado_en FROM empleado_sueldos WHERE empleado_id = ? ORDER BY vigente_desde ASC, id ASC",
        [id],
      );
      return res.json(rows);
    }

    const [rows] = await pool.query(
      "SELECT id, empleado_id, sueldo_semanal, vigente_desde, creado_en FROM empleado_sueldos ORDER BY vigente_desde ASC, id ASC",
    );
    res.json(rows);
  } catch (error) {
    next(error);
  }
}

async function store(req, res, next) {
  try {
    const { nombre, telefono, activo, sueldo_semanal, vigente_desde } =
      req.body;
    if (!nombre || !String(nombre).trim()) {
      return res
        .status(400)
        .json({ error: "El nombre del empleado es obligatorio" });
    }

    const activoVal = normalizarActivo(activo, 1);
    const sueldoNum =
      activoVal === 2 &&
      sueldo_semanal !== undefined &&
      sueldo_semanal !== null &&
      sueldo_semanal !== ""
        ? Number(sueldo_semanal)
        : null;

    if (
      activoVal === 2 &&
      (sueldoNum === null || Number.isNaN(sueldoNum) || sueldoNum <= 0)
    ) {
      return res.status(400).json({
        error: "El sueldo semanal es obligatorio y debe ser mayor a 0",
      });
    }

    const [result] = await pool.query(
      "INSERT INTO empleados (nombre, telefono, activo, sueldo_semanal) VALUES (?, ?, ?, ?)",
      [String(nombre).trim(), telefono || null, activoVal, sueldoNum],
    );

    if (activoVal === 2 && sueldoNum !== null) {
      const fechaVigencia =
        vigente_desde && String(vigente_desde).trim()
          ? String(vigente_desde).trim().slice(0, 10)
          : hoyISO();

      await pool.query(
        "INSERT INTO empleado_sueldos (empleado_id, sueldo_semanal, vigente_desde) VALUES (?, ?, ?)",
        [result.insertId, sueldoNum, fechaVigencia],
      );
    }

    const [rows] = await pool.query(
      "SELECT id, nombre, telefono, activo, sueldo_semanal, creado_en FROM empleados WHERE id = ?",
      [result.insertId],
    );

    res.status(201).json(rows[0]);
  } catch (error) {
    next(error);
  }
}

async function update(req, res, next) {
  try {
    const id = Number(req.params.id);
    const { nombre, telefono, activo, sueldo_semanal, vigente_desde } =
      req.body;

    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: "ID de empleado inválido" });
    }
    if (!nombre || !String(nombre).trim()) {
      return res
        .status(400)
        .json({ error: "El nombre del empleado es obligatorio" });
    }

    const [existentes] = await pool.query(
      "SELECT id, activo, sueldo_semanal FROM empleados WHERE id = ?",
      [id],
    );
    if (existentes.length === 0) {
      return res.status(404).json({ error: "Empleado no encontrado" });
    }

    const previo = existentes[0];
    const activoVal = normalizarActivo(activo, Number(previo.activo) || 1);
    const sueldoNum =
      activoVal === 2 &&
      sueldo_semanal !== undefined &&
      sueldo_semanal !== null &&
      sueldo_semanal !== ""
        ? Number(sueldo_semanal)
        : null;

    if (
      activoVal === 2 &&
      (sueldoNum === null || Number.isNaN(sueldoNum) || sueldoNum <= 0)
    ) {
      return res.status(400).json({
        error: "El sueldo semanal es obligatorio y debe ser mayor a 0",
      });
    }

    await pool.query(
      "UPDATE empleados SET nombre = ?, telefono = ?, activo = ?, sueldo_semanal = ? WHERE id = ?",
      [String(nombre).trim(), telefono || null, activoVal, sueldoNum, id],
    );

    const sueldoPrevioNum = Number(previo.sueldo_semanal || 0);
    if (
      activoVal === 2 &&
      sueldoNum !== null &&
      (Number(previo.activo) !== 2 || sueldoNum !== sueldoPrevioNum)
    ) {
      const fechaVigencia =
        vigente_desde && String(vigente_desde).trim()
          ? String(vigente_desde).trim().slice(0, 10)
          : hoyISO();

      await pool.query(
        "INSERT INTO empleado_sueldos (empleado_id, sueldo_semanal, vigente_desde) VALUES (?, ?, ?)",
        [id, sueldoNum, fechaVigencia],
      );
    }

    const [rows] = await pool.query(
      "SELECT id, nombre, telefono, activo, sueldo_semanal, creado_en FROM empleados WHERE id = ?",
      [id],
    );

    res.json(rows[0]);
  } catch (error) {
    next(error);
  }
}

async function destroy(req, res, next) {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: "ID de empleado inválido" });
    }

    const [result] = await pool.query("DELETE FROM empleados WHERE id = ?", [
      id,
    ]);
    if (result.affectedRows === 0) {
      return res.status(404).json({ error: "Empleado no encontrado" });
    }

    res.json({ mensaje: "Empleado eliminado correctamente" });
  } catch (error) {
    if (error.code === "ER_ROW_IS_REFERENCED_2") {
      return res.status(409).json({
        error: "No se puede eliminar el empleado porque tiene pagos asociados",
      });
    }
    next(error);
  }
}

module.exports = {
  index,
  show,
  historialSueldos,
  store,
  update,
  destroy,
};
