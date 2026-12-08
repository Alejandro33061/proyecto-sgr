const express = require('express');
const router = express.Router();
const { db } = require('../config/db');
const { protegerRutaAdmin } = require('../middlewares/auth');

// Obtener todos los trimestres y el trimestre seleccionado en sesión
router.get('/trimestres', (req, res) => {
    db.query('SELECT * FROM trimestres ORDER BY fecha_inicio DESC', (err, results) => {
        if (err) return res.status(500).json({ success: false, message: err.message });

        const trimestreActivoDB = results.find(t => t.estado === 'ACTIVO') || results[0] || null;
        const idSeleccionado = req.session.id_trimestre_activo || (trimestreActivoDB ? trimestreActivoDB.id_trimestre : null);

        res.json({
            success: true,
            datos: results,
            trimestreActualId: idSeleccionado
        });
    });
});

// Crear un nuevo trimestre o rango de período (ej. Octubre - Noviembre)
router.post('/trimestres', protegerRutaAdmin, (req, res) => {
    const { nombre, anio, numero_trimestre, fecha_inicio, fecha_fin, activar_inmediato } = req.body;

    if (!nombre || !fecha_inicio || !fecha_fin) {
        return res.status(400).json({ success: false, message: 'Nombre, fecha de inicio y fecha de término son obligatorios.' });
    }

    const insertar = () => {
        const estadoInicial = activar_inmediato ? 'ACTIVO' : 'PLANIFICADO';
        const query = `INSERT INTO trimestres (nombre, anio, numero_trimestre, fecha_inicio, fecha_fin, estado) VALUES (?, ?, ?, ?, ?, ?)`;
        db.query(
            query,
            [nombre, anio || new Date().getFullYear(), numero_trimestre || 4, fecha_inicio, fecha_fin, estadoInicial],
            (err, result) => {
                if (err) return res.status(500).json({ success: false, message: err.message });
                if (activar_inmediato && req.session) {
                    req.session.id_trimestre_activo = result.insertId;
                }
                res.json({ success: true, id: result.insertId, message: 'Período trimestral creado exitosamente.' });
            }
        );
    };

    if (activar_inmediato) {
        db.query("UPDATE trimestres SET estado = 'CERRADO' WHERE estado = 'ACTIVO'", () => insertar());
    } else {
        insertar();
    }
});

// Cambiar el trimestre de trabajo en la sesión actual (para consultar o trabajar en otro)
router.post('/trimestres/seleccionar', (req, res) => {
    const { id_trimestre } = req.body;
    db.query('SELECT * FROM trimestres WHERE id_trimestre = ?', [id_trimestre], (err, results) => {
        if (err || results.length === 0) {
            return res.status(404).json({ success: false, message: 'Trimestre no encontrado.' });
        }
        req.session.id_trimestre_activo = results[0].id_trimestre;
        res.json({
            success: true,
            trimestre: results[0],
            message: `Cambiado a período: ${results[0].nombre}`
        });
    });
});

// Cerrar trimestre actual y traspasar actividades no concluidas al siguiente trimestre/semestre
router.post('/trimestres/traspasar-pendientes', protegerRutaAdmin, (req, res) => {
    const { id_trimestre_origen, id_trimestre_destino } = req.body;

    if (!id_trimestre_origen || !id_trimestre_destino || id_trimestre_origen === id_trimestre_destino) {
        return res.status(400).json({ success: false, message: 'Debe seleccionar un trimestre origen y destino distintos.' });
    }

    const sqlTraspaso = `
        UPDATE atenciones 
        SET id_trimestre = ?, 
            descripcion = CONCAT(IFNULL(descripcion, ''), ' [Traspasado desde período anterior]')
        WHERE id_trimestre = ? 
        AND estado IN ('INGRESADO', 'PENDIENTE', 'EN PROCESO')
    `;

    db.query(sqlTraspaso, [id_trimestre_destino, id_trimestre_origen], (err, result) => {
        if (err) return res.status(500).json({ success: false, message: err.message });

        db.query("UPDATE trimestres SET estado = 'CERRADO' WHERE id_trimestre = ?", [id_trimestre_origen], () => {
            db.query("UPDATE trimestres SET estado = 'ACTIVO' WHERE id_trimestre = ?", [id_trimestre_destino], () => {
                if (req.session) req.session.id_trimestre_activo = id_trimestre_destino;
                res.json({
                    success: true,
                    traspasadas: result.affectedRows,
                    message: `Cierre completado: ${result.affectedRows} gestión(es) pendiente(s) fueron trasladadas al nuevo período.`
                });
            });
        });
    });
});

module.exports = router;