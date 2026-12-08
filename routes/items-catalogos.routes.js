const express = require('express');
const router = express.Router();
const { db } = require('../config/db');
const { protegerRutaAdmin } = require('../middlewares/auth');

// --- CRUD ÍTEMS Y METAS ---
router.get('/items', (req, res) => {
    const idTrim = req.query.id_trimestre;
    let query = `
        SELECT im.*, t.nombre AS trimestre_nombre, t.anio AS trimestre_anio
        FROM items_metas im
        LEFT JOIN trimestres t ON im.id_trimestre = t.id_trimestre
        WHERE 1=1
    `;
    const params = [];
    if (idTrim && idTrim !== 'all') {
        query += ' AND (im.id_trimestre = ? OR im.id_trimestre IS NULL)';
        params.push(parseInt(idTrim, 10));
    }
    query += ' ORDER BY im.id_item ASC';

    db.query(query, params, (err, results) => {
        if (err) return res.status(500).json({ success: false, message: err.message });
        res.json({ success: true, datos: results });
    });
});

router.post('/items', protegerRutaAdmin, (req, res) => {
    let { codigo, nombre, descripcion, meta_mensual, delegacion, tipo_atencion, ponderacion, estado, id_trimestre } = req.body;
    const anioActual = new Date().getFullYear();

    const metaMensualNum = Math.max(1, parseInt(meta_mensual, 10) || 1);
    const ponderacionNum = Math.min(100, Math.max(1, parseInt(ponderacion, 10) || 20));
    const delegacionFinal = delegacion && delegacion.trim() !== '' ? delegacion.trim() : 'Todas (Comunal)';
    const tipoFinal = tipo_atencion && tipo_atencion.trim() !== '' ? tipo_atencion.trim() : 'General';
    const trimestreFinal = id_trimestre ? parseInt(id_trimestre, 10) : ((req.session && req.session.id_trimestre_activo) || null);

    const guardarItem = (codigoFinal) => {
        const query = `
            INSERT INTO items_metas 
            (codigo, nombre, descripcion, meta_mensual, delegacion, tipo_atencion, ponderacion, estado, id_trimestre) 
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        `;
        db.query(
            query,
            [codigoFinal, nombre, descripcion || 'Sin descripción', metaMensualNum, delegacionFinal, tipoFinal, ponderacionNum, estado || 'Vigente', trimestreFinal],
            (err, result) => {
                if (err) return res.status(500).json({ success: false, message: err.message });
                res.json({ success: true, id: result.insertId, codigo: codigoFinal });
            }
        );
    };

    if (!codigo || String(codigo).trim() === '' || String(codigo).trim().toLowerCase() === 'auto') {
        db.query('SELECT codigo FROM items_metas', (err, results) => {
            if (err) return res.status(500).json({ success: false, message: err.message });

            const numerosUsados = results
                .map(r => {
                    if (r.codigo) {
                        const match = r.codigo.match(/\d+$/);
                        return match ? parseInt(match[0], 10) : null;
                    }
                    return null;
                })
                .filter(n => n !== null && n > 0)
                .sort((a, b) => a - b);

            let libre = 1;
            while (numerosUsados.includes(libre)) { libre++; }

            const numFormateado = String(libre).padStart(2, '0');
            const codigoGenerado = `MET-${anioActual}-${numFormateado}`;
            guardarItem(codigoGenerado);
        });
    } else {
        guardarItem(codigo);
    }
});

router.put('/items/:id', protegerRutaAdmin, (req, res) => {
    const { id } = req.params;
    const { codigo, nombre, descripcion, meta_mensual, delegacion, tipo_atencion, ponderacion, estado, id_trimestre } = req.body;

    const metaMensualNum = Math.max(1, parseInt(meta_mensual, 10) || 1);
    const ponderacionNum = Math.min(100, Math.max(1, parseInt(ponderacion, 10) || 20));
    const delegacionFinal = delegacion && delegacion.trim() !== '' ? delegacion.trim() : 'Todas (Comunal)';
    const tipoFinal = tipo_atencion && tipo_atencion.trim() !== '' ? tipo_atencion.trim() : 'General';
    const trimestreFinal = id_trimestre ? parseInt(id_trimestre, 10) : null;

    const query = `
        UPDATE items_metas 
        SET codigo=?, nombre=?, descripcion=?, meta_mensual=?, delegacion=?, tipo_atencion=?, ponderacion=?, estado=?, id_trimestre=? 
        WHERE id_item=?
    `;
    db.query(
        query,
        [codigo, nombre, descripcion, metaMensualNum, delegacionFinal, tipoFinal, ponderacionNum, estado, trimestreFinal, id],
        (err) => {
            if (err) return res.status(500).json({ success: false, message: err.message });
            res.json({ success: true });
        }
    );
});

router.delete('/items/:id', protegerRutaAdmin, (req, res) => {
    const { id } = req.params;
    db.query('DELETE FROM items_metas WHERE id_item = ?', [id], (err) => {
        if (err) return res.status(500).json({ success: false, message: err.message });
        res.json({ success: true });
    });
});

// --- CRUD TIPOS DE ATENCIÓN ---
router.get('/tipos-atencion', (req, res) => {
    db.query('SELECT * FROM tipos_atencion ORDER BY id_tipo ASC', (err, results) => {
        if (err) return res.status(500).json({ success: false, message: err.message });
        res.json({ success: true, datos: results });
    });
});

router.post('/tipos-atencion', protegerRutaAdmin, (req, res) => {
    let { codigo, nombre, descripcion, delegacion, estado } = req.body;

    const guardarTipo = (codigoFinal) => {
        const query = `INSERT INTO tipos_atencion (codigo, nombre, descripcion, delegacion, estado) VALUES (?, ?, ?, ?, ?)`;
        db.query(query, [codigoFinal, nombre, descripcion || 'Sin descripción', delegacion || 'Todas (Comunal)', estado || 'ACTIVO'], (err, result) => {
            if (err) return res.status(500).json({ success: false, message: err.message });
            res.json({ success: true, id: result.insertId, codigo: codigoFinal });
        });
    };

    if (!codigo || String(codigo).trim() === '' || String(codigo).trim().toLowerCase().includes('auto')) {
        db.query('SELECT codigo FROM tipos_atencion', (err, results) => {
            if (err) return res.status(500).json({ success: false, message: err.message });

            const numerosUsados = results
                .map(r => {
                    if (r.codigo) {
                        const match = r.codigo.match(/\d+/);
                        return match ? parseInt(match[0], 10) : null;
                    }
                    return null;
                })
                .filter(n => n !== null && n > 0)
                .sort((a, b) => a - b);

            let libre = 1;
            while (numerosUsados.includes(libre)) { libre++; }

            const codigoGenerado = `TAT-${String(libre).padStart(2, '0')}`;
            guardarTipo(codigoGenerado);
        });
    } else {
        guardarTipo(codigo);
    }
});

router.put('/tipos-atencion/:id', protegerRutaAdmin, (req, res) => {
    const { id } = req.params;
    const { codigo, nombre, descripcion, delegacion, estado } = req.body;
    const query = `UPDATE tipos_atencion SET codigo=?, nombre=?, descripcion=?, delegacion=?, estado=? WHERE id_tipo=?`;
    db.query(query, [codigo, nombre, descripcion, delegacion || 'Todas (Comunal)', estado, id], (err) => {
        if (err) return res.status(500).json({ success: false, message: err.message });
        res.json({ success: true });
    });
});

router.delete('/tipos-atencion/:id', protegerRutaAdmin, (req, res) => {
    const { id } = req.params;

    db.query('SELECT nombre FROM tipos_atencion WHERE id_tipo = ?', [id], (err, results) => {
        if (err || results.length === 0) return res.status(404).json({ success: false, message: 'Tipo no encontrado' });

        const nombreTipo = results[0].nombre;
        const checkQuery = `
            SELECT 
                (SELECT COUNT(*) FROM sub_atenciones WHERE tipo_asociado = ?) AS total_sub,
                (SELECT COUNT(*) FROM atenciones WHERE tipo_atencion = ?) AS total_atenciones
        `;

        db.query(checkQuery, [nombreTipo, nombreTipo], (errCheck, checkRes) => {
            if (errCheck) return res.status(500).json({ success: false, message: errCheck.message });

            const totalSub = checkRes[0].total_sub;
            const totalAtenciones = checkRes[0].total_atenciones;

            if (totalSub > 0 || totalAtenciones > 0) {
                return res.status(400).json({
                    success: false,
                    message: `No se puede eliminar: Existen ${totalSub} Sub Atención(es) y ${totalAtenciones} Atención(es) asociadas.`
                });
            }

            db.query('DELETE FROM tipos_atencion WHERE id_tipo = ?', [id], (errDel) => {
                if (errDel) return res.status(500).json({ success: false, message: errDel.message });
                res.json({ success: true });
            });
        });
    });
});

// --- CRUD SUB ATENCIONES ---
router.get('/sub-atenciones', (req, res) => {
    db.query('SELECT * FROM sub_atenciones ORDER BY id_sub ASC', (err, results) => {
        if (err) return res.status(500).json({ success: false, message: err.message });
        res.json({ success: true, datos: results });
    });
});

router.post('/sub-atenciones', protegerRutaAdmin, (req, res) => {
    const { codigo, nombre, id_tipo_atencion, tipo_asociado, estado } = req.body;

    const procesarInsercion = (tipoNom, codigoPadre) => {
        const guardarSub = (codigoFinal) => {
            const query = `INSERT INTO sub_atenciones (codigo, nombre, tipo_asociado, estado) VALUES (?, ?, ?, ?)`;
            db.query(query, [codigoFinal, nombre, tipoNom, estado || 'ACTIVO'], (err, result) => {
                if (err) return res.status(500).json({ success: false, message: err.message });
                res.json({ success: true, id: result.insertId, codigo: codigoFinal });
            });
        };

        if (!codigo || String(codigo).trim() === '' || String(codigo).trim().toLowerCase().includes('auto')) {
            db.query('SELECT codigo FROM sub_atenciones WHERE tipo_asociado = ?', [tipoNom], (errSub, resultsSub) => {
                if (errSub) return res.status(500).json({ success: false, message: errSub.message });

                const matchPadre = (codigoPadre || '').match(/\d+/);
                const prefixPadre = matchPadre ? matchPadre[0].padStart(2, '0') : '01';

                const numerosSub = resultsSub
                    .map(r => {
                        if (r.codigo && r.codigo.length >= 2) {
                            const ultimosDos = r.codigo.slice(-2);
                            const num = parseInt(ultimosDos, 10);
                            return isNaN(num) ? null : num;
                        }
                        return null;
                    })
                    .filter(n => n !== null && n > 0)
                    .sort((a, b) => a - b);

                let libre = 1;
                while (numerosSub.includes(libre)) { libre++; }

                const subNumFormatted = String(libre).padStart(2, '0');
                const codigoGenerado = `SAT-${prefixPadre}${subNumFormatted}`;
                guardarSub(codigoGenerado);
            });
        } else {
            guardarSub(codigo);
        }
    };

    if (id_tipo_atencion) {
        db.query('SELECT nombre, codigo FROM tipos_atencion WHERE id_tipo = ?', [id_tipo_atencion], (err, resTipo) => {
            let tipoNom = tipo_asociado || 'General';
            let codigoPadre = 'TAT-01';
            if (!err && resTipo.length > 0) {
                tipoNom = resTipo[0].nombre;
                codigoPadre = resTipo[0].codigo;
            }
            procesarInsercion(tipoNom, codigoPadre);
        });
    } else {
        procesarInsercion(tipo_asociado || 'General', 'TAT-01');
    }
});

router.put('/sub-atenciones/:id', protegerRutaAdmin, (req, res) => {
    const { id } = req.params;
    const { codigo, nombre, id_tipo_atencion, tipo_asociado, estado } = req.body;
    let tipoFinal = tipo_asociado || 'General';

    const updateSub = (tipoNom) => {
        const query = `UPDATE sub_atenciones SET codigo=?, nombre=?, tipo_asociado=?, estado=? WHERE id_sub=?`;
        db.query(query, [codigo, nombre, tipoNom, estado, id], (err) => {
            if (err) return res.status(500).json({ success: false, message: err.message });
            res.json({ success: true });
        });
    };

    if (id_tipo_atencion) {
        db.query('SELECT nombre FROM tipos_atencion WHERE id_tipo = ?', [id_tipo_atencion], (err, resTipo) => {
            if (!err && resTipo.length > 0) tipoFinal = resTipo[0].nombre;
            updateSub(tipoFinal);
        });
    } else {
        updateSub(tipoFinal);
    }
});

router.delete('/sub-atenciones/:id', protegerRutaAdmin, (req, res) => {
    const { id } = req.params;

    db.query('SELECT nombre FROM sub_atenciones WHERE id_sub = ?', [id], (err, results) => {
        if (err || results.length === 0) return res.status(404).json({ success: false, message: 'Sub atención no encontrada' });

        const nombreSub = results[0].nombre;

        db.query('SELECT COUNT(*) AS total FROM atenciones WHERE sub_atencion = ?', [nombreSub], (errCheck, checkRes) => {
            if (errCheck) return res.status(500).json({ success: false, message: errCheck.message });

            if (checkRes[0].total > 0) {
                return res.status(400).json({
                    success: false,
                    message: `No se puede eliminar: Esta Sub Atención tiene ${checkRes[0].total} atención(es) vinculada(s).`
                });
            }

            db.query('DELETE FROM sub_atenciones WHERE id_sub = ?', [id], (errDel) => {
                if (errDel) return res.status(500).json({ success: false, message: errDel.message });
                res.json({ success: true });
            });
        });
    });
});

router.get('/sub-atenciones-por-tipo/:tipoNombre', (req, res) => {
    const { tipoNombre } = req.params;
    db.query('SELECT * FROM sub_atenciones WHERE tipo_asociado = ? AND estado = "ACTIVO"', [tipoNombre], (err, results) => {
        if (err) return res.status(500).json({ success: false, message: err.message });
        res.json({ success: true, datos: results });
    });
});

module.exports = router;