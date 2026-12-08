const express = require('express');
const router = express.Router();
const { db } = require('../config/db');
const { protegerRutaAdmin } = require('../middlewares/auth');

// Jerarquía de cargos directivos comunitarios (mayor número = mayor rango)
function obtenerNivelCargoDirectivo(cargo) {
    const c = String(cargo || '').trim().toLowerCase();
    if (c === 'presidente') return 3;
    if (c === 'secretario' || c === 'tesorero') return 2;
    return 1;
}

// Listar organizaciones comunitarias con su delegación y directiva (Presidente, Secretario, Tesorero)
router.get('/organizaciones', (req, res) => {
    const search = req.query.search || '';
    const idDelegacion = req.query.id_delegacion || '';
    const subfamilia = req.query.subfamilia || '';
    const cargoFiltro = req.query.cargo || '';

    let query = `
        SELECT 
            o.*,
            d.nombre AS nombre_delegacion,
            d.codigo AS codigo_delegacion,
            MAX(CASE WHEN dir.cargo = 'Presidente' AND dir.estado = 'ACTIVO' THEN CONCAT(dir.nombre, ' (', dir.rut, ')') END) AS presidente,
            MAX(CASE WHEN dir.cargo = 'Presidente' AND dir.estado = 'ACTIVO' THEN dir.rut END) AS rut_presidente,
            MAX(CASE WHEN dir.cargo = 'Secretario' AND dir.estado = 'ACTIVO' THEN CONCAT(dir.nombre, ' (', dir.rut, ')') END) AS secretario,
            MAX(CASE WHEN dir.cargo = 'Secretario' AND dir.estado = 'ACTIVO' THEN dir.rut END) AS rut_secretario,
            MAX(CASE WHEN dir.cargo = 'Tesorero' AND dir.estado = 'ACTIVO' THEN CONCAT(dir.nombre, ' (', dir.rut, ')') END) AS tesorero,
            MAX(CASE WHEN dir.cargo = 'Tesorero' AND dir.estado = 'ACTIVO' THEN dir.rut END) AS rut_tesorero
        FROM organizaciones_comunitarias o
        LEFT JOIN delegaciones d ON o.id_delegacion = d.id_delegacion
        LEFT JOIN directiva_organizacion dir ON o.id_organizacion = dir.id_organizacion
        WHERE 1=1
    `;
    const params = [];

    if (idDelegacion) {
        query += ' AND o.id_delegacion = ?';
        params.push(idDelegacion);
    }

    if (subfamilia) {
        query += ' AND o.subfamilia = ?';
        params.push(subfamilia);
    }

    if (search) {
        query += ` AND (
            o.nombre LIKE ? OR 
            o.codigo LIKE ? OR 
            o.territorio LIKE ? OR 
            dir.nombre LIKE ? OR 
            dir.rut LIKE ?
        )`;
        const term = `%${search}%`;
        params.push(term, term, term, term, term);
    }

    query += ' GROUP BY o.id_organizacion';

    if (cargoFiltro === 'Presidente') {
        query += ' HAVING presidente IS NOT NULL';
    } else if (cargoFiltro === 'Secretario') {
        query += ' HAVING secretario IS NOT NULL';
    } else if (cargoFiltro === 'Tesorero') {
        query += ' HAVING tesorero IS NOT NULL';
    }

    query += ' ORDER BY o.id_organizacion DESC';

    db.query(query, params, (err, results) => {
        if (err) return res.status(500).json({ success: false, message: err.message });
        res.json({ success: true, datos: results });
    });
});

// Crear nueva organización comunitaria (JJVV o Funcional)
router.post('/organizaciones', (req, res) => {
    const { codigo, nombre, tipo_organizacion, subfamilia, id_delegacion, territorio, direccion, estado } = req.body;

    if (!nombre || !id_delegacion) {
        return res.status(400).json({ success: false, message: 'El nombre de la organización y la delegación son obligatorios.' });
    }

    db.query('SELECT territorio FROM delegaciones WHERE id_delegacion = ?', [id_delegacion], (errDel, resDel) => {
        const territorioFinal = (territorio && territorio.trim() !== '')
            ? territorio
            : (resDel && resDel[0] ? resDel[0].territorio : 'Territorio Comunal');

        const codigoFinal = (codigo && codigo.trim() !== '' && !codigo.toLowerCase().includes('auto'))
            ? codigo
            : `ORG-${String(Math.floor(1000 + Math.random() * 9000))}`;

        const query = `
            INSERT INTO organizaciones_comunitarias 
            (codigo, nombre, tipo_organizacion, subfamilia, id_delegacion, territorio, direccion, estado) 
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        `;

        db.query(
            query,
            [
                codigoFinal,
                nombre.trim(),
                tipo_organizacion || 'Organización Territorial',
                subfamilia || 'Junta de Vecinos',
                id_delegacion,
                territorioFinal,
                direccion || '',
                estado || 'VIGENTE'
            ],
            (err, result) => {
                if (err) return res.status(500).json({ success: false, message: err.message });
                res.json({ success: true, id: result.insertId, codigo: codigoFinal, message: 'Organización registrada correctamente.' });
            }
        );
    });
});

// Actualizar organización comunitaria
router.put('/organizaciones/:id', (req, res) => {
    const { id } = req.params;
    const { codigo, nombre, tipo_organizacion, subfamilia, id_delegacion, territorio, direccion, estado } = req.body;

    const query = `
        UPDATE organizaciones_comunitarias 
        SET codigo=?, nombre=?, tipo_organizacion=?, subfamilia=?, id_delegacion=?, territorio=?, direccion=?, estado=? 
        WHERE id_organizacion=?
    `;

    db.query(
        query,
        [codigo, nombre, tipo_organizacion, subfamilia, id_delegacion, territorio, direccion, estado, id],
        (err) => {
            if (err) return res.status(500).json({ success: false, message: err.message });
            res.json({ success: true, message: 'Organización actualizada.' });
        }
    );
});

// Eliminar organización comunitaria
router.delete('/organizaciones/:id', protegerRutaAdmin, (req, res) => {
    const { id } = req.params;
    db.query('DELETE FROM directiva_organizacion WHERE id_organizacion = ?', [id], () => {
        db.query('DELETE FROM organizaciones_comunitarias WHERE id_organizacion = ?', [id], (err) => {
            if (err) return res.status(500).json({ success: false, message: err.message });
            res.json({ success: true, message: 'Organización eliminada.' });
        });
    });
});

// --- ORGANIGRAMA / DIRECTIVA (PRESIDENTE, SECRETARIO, TESORERO POR RUT) ---

router.get('/dirigentes/buscar', (req, res) => {
    const rutRaw = String(req.query.rut || '').trim();
    if (!rutRaw) {
        return res.json({ success: true, encontrado: false, datos: [] });
    }

    const rutLimpio = rutRaw.replace(/[.\-\s]/g, '').toUpperCase();

    const query = `
        SELECT 
            dir.id_directiva,
            dir.cargo,
            dir.rut,
            dir.nombre,
            dir.telefono,
            o.id_organizacion,
            o.nombre AS nombre_organizacion,
            o.subfamilia,
            d.nombre AS nombre_delegacion
        FROM directiva_organizacion dir
        INNER JOIN organizaciones_comunitarias o ON dir.id_organizacion = o.id_organizacion
        LEFT JOIN delegaciones d ON o.id_delegacion = d.id_delegacion
        WHERE dir.estado = 'ACTIVO'
          AND REPLACE(REPLACE(REPLACE(UPPER(dir.rut), '.', ''), '-', ''), ' ', '') = ?
    `;

    db.query(query, [rutLimpio], (err, results) => {
        if (err) return res.status(500).json({ success: false, message: err.message });
        res.json({
            success: true,
            encontrado: results.length > 0,
            datos: results
        });
    });
});

router.get('/organizaciones/:id/directiva', (req, res) => {
    const { id } = req.params;
    const query = `
        SELECT * FROM directiva_organizacion 
        WHERE id_organizacion = ? 
        ORDER BY FIELD(cargo, 'Presidente', 'Secretario', 'Tesorero'), id_directiva DESC
    `;
    db.query(query, [id], (err, results) => {
        if (err) return res.status(500).json({ success: false, message: err.message });
        res.json({ success: true, datos: results });
    });
});

// Asignar o reemplazar cargo en la directiva (Presidente, Secretario o Tesorero)
router.post('/organizaciones/:id/directiva', (req, res) => {
    const { id } = req.params;
    const { cargo, rut, nombre, telefono, correo } = req.body;

    const cargosValidos = ['Presidente', 'Secretario', 'Tesorero'];
    if (!cargosValidos.includes(cargo)) {
        return res.status(400).json({ success: false, message: 'Cargo inválido. Debe ser Presidente, Secretario o Tesorero.' });
    }
    if (!rut || !nombre) {
        return res.status(400).json({ success: false, message: 'El RUT y el nombre del dirigente son obligatorios.' });
    }

    const rutLimpio = rut.replace(/[.\-\s]/g, '').toUpperCase();
    const nivelNuevo = obtenerNivelCargoDirectivo(cargo);

    // Buscar TODOS los cargos activos que tenga ese RUT (tanto en esta organización como en otras)
    const sqlCheck = `
        SELECT 
            dir.cargo,
            o.id_organizacion,
            o.nombre AS nombre_organizacion,
            d.nombre AS nombre_delegacion
        FROM directiva_organizacion dir
        INNER JOIN organizaciones_comunitarias o ON dir.id_organizacion = o.id_organizacion
        LEFT JOIN delegaciones d ON o.id_delegacion = d.id_delegacion
        WHERE dir.estado = 'ACTIVO'
          AND REPLACE(REPLACE(REPLACE(UPPER(dir.rut), '.', ''), '-', ''), ' ', '') = ?
    `;

    db.query(sqlCheck, [rutLimpio], (errCheck, registrosExistentes) => {
        if (errCheck) return res.status(500).json({ success: false, message: errCheck.message });

        for (const reg of registrosExistentes) {
            // Caso A: Ya tiene un cargo activo dentro de esta MISMA organización
            if (String(reg.id_organizacion) === String(id)) {
                return res.status(400).json({
                    success: false,
                    message: `Duplicidad en directiva: El RUT ${rut} ya ocupa el cargo de ${reg.cargo} en esta misma organización ("${reg.nombre_organizacion}").`
                });
            }

            // Caso B: Ya tiene un cargo activo en OTRA organización con rango igual o superior
            const nivelExistente = obtenerNivelCargoDirectivo(reg.cargo);
            if (nivelNuevo >= nivelExistente) {
                const nombreDel = reg.nombre_delegacion || 'Sin delegación';
                return res.status(400).json({
                    success: false,
                    message: `Incompatibilidad directiva: El RUT ${rut} ya ejerce como ${reg.cargo} en "${reg.nombre_organizacion}" (${nombreDel}). En otra organización no puede asumir un cargo de igual o superior rango.`
                });
            }
        }

        // Si pasa todas las validaciones, desactivar el titular anterior del cargo (si había otro) y guardar
        db.query(
            'UPDATE directiva_organizacion SET estado = "HISTORICO" WHERE id_organizacion = ? AND cargo = ? AND estado = "ACTIVO"',
            [id, cargo],
            () => {
                const insertSQL = `
                    INSERT INTO directiva_organizacion (id_organizacion, cargo, rut, nombre, telefono, correo, estado) 
                    VALUES (?, ?, ?, ?, ?, ?, 'ACTIVO')
                `;
                db.query(insertSQL, [id, cargo, rut.trim(), nombre.trim(), telefono || '', correo || ''], (err, result) => {
                    if (err) return res.status(500).json({ success: false, message: err.message });
                    res.json({ success: true, id: result.insertId, message: `${cargo} asignado correctamente.` });
                });
            }
        );
    });
});

// Eliminar integrante de directiva
router.delete('/directiva/:idDirectiva', (req, res) => {
    const { idDirectiva } = req.params;
    db.query('DELETE FROM directiva_organizacion WHERE id_directiva = ?', [idDirectiva], (err) => {
        if (err) return res.status(500).json({ success: false, message: err.message });
        res.json({ success: true });
    });
});

module.exports = router;