const express = require('express');
const router = express.Router();
const { db } = require('../config/db');
const { protegerRutaAdmin } = require('../middlewares/auth');

// --- CRUD DELEGACIONES ---
router.get('/delegaciones', (req, res) => {
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 10;
    const offset = (page - 1) * limit;
    const search = req.query.search || '';
    const estado = req.query.estado || '';

    let query = 'SELECT SQL_CALC_FOUND_ROWS * FROM delegaciones WHERE 1=1';
    let params = [];

    if (search) {
        query += ' AND (nombre LIKE ? OR codigo LIKE ? OR comuna LIKE ? OR territorio LIKE ?)';
        params.push(`%${search}%`, `%${search}%`, `%${search}%`, `%${search}%`);
    }
    if (estado) {
        query += ' AND estado = ?';
        params.push(estado);
    }

    query += ' ORDER BY id_delegacion ASC LIMIT ? OFFSET ?';
    params.push(limit, offset);

    db.query(query, params, (err, results) => {
        if (err) return res.status(500).json({ success: false, message: err.message });

        db.query('SELECT FOUND_ROWS() as total', (errTotal, totalRes) => {
            if (errTotal) return res.status(500).json({ success: false, message: errTotal.message });
            const total = totalRes[0].total;

            res.json({
                success: true,
                datos: results,
                paginacion: {
                    totalRegistros: total,
                    totalPaginas: Math.ceil(total / limit) || 1,
                    paginaActual: page,
                    limite: limit
                }
            });
        });
    });
});

router.post('/delegaciones', protegerRutaAdmin, (req, res) => {
    let { codigo, nombre, territorio, direccion, comuna, estado } = req.body;
    const comunaFinal = comuna && comuna.trim() !== '' ? comuna : 'La Serena';
    const territorioFinal = territorio && territorio.trim() !== '' ? territorio : 'Territorio Urbano';

    const guardarDelegacion = (codigoFinal) => {
        const query = `INSERT INTO delegaciones (codigo, nombre, territorio, direccion, comuna, estado) VALUES (?, ?, ?, ?, ?, ?)`;
        db.query(query, [codigoFinal, nombre, territorioFinal, direccion || 'Prat 451', comunaFinal, estado || 'ACTIVO'], (err, result) => {
            if (err) return res.status(500).json({ success: false, message: err.message });
            res.json({ success: true, id: result.insertId, codigo: codigoFinal });
        });
    };

    if (!codigo || codigo.trim() === '' || codigo.toLowerCase().includes('auto')) {
        db.query('SELECT codigo FROM delegaciones', (err, results) => {
            if (err) return res.status(500).json({ success: false, message: err.message });

            const numeros = results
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
            while (numeros.includes(libre)) { libre++; }

            const codigoGenerado = `DEL-${String(libre).padStart(3, '0')}`;
            guardarDelegacion(codigoGenerado);
        });
    } else {
        guardarDelegacion(codigo);
    }
});

router.put('/delegaciones/:id', protegerRutaAdmin, (req, res) => {
    const { id } = req.params;
    const { codigo, nombre, territorio, direccion, comuna, estado } = req.body;
    const comunaFinal = comuna && comuna.trim() !== '' ? comuna : 'La Serena';
    const territorioFinal = territorio && territorio.trim() !== '' ? territorio : 'Territorio Urbano';
    const query = `UPDATE delegaciones SET codigo = ?, nombre = ?, territorio = ?, direccion = ?, comuna = ?, estado = ? WHERE id_delegacion = ?`;
    db.query(query, [codigo, nombre, territorioFinal, direccion, comunaFinal, estado, id], (err) => {
        if (err) return res.status(500).json({ success: false, message: err.message });
        res.json({ success: true });
    });
});

router.delete('/delegaciones/:id', protegerRutaAdmin, (req, res) => {
    const { id } = req.params;
    db.query('DELETE FROM delegaciones WHERE id_delegacion = ?', [id], (err) => {
        if (err) return res.status(500).json({ success: false, message: err.message });
        res.json({ success: true });
    });
});

// --- CRUD ROLES ---
router.get('/roles', (req, res) => {
    db.query('SELECT id_rol, codigo, nombre, descripcion, permisos, alcance FROM roles ORDER BY id_rol ASC', (err, results) => {
        if (err) return res.status(500).json({ success: false, message: err.message });
        res.json({ success: true, datos: results });
    });
});

router.post('/roles', protegerRutaAdmin, (req, res) => {
    let { codigo, nombre, descripcion, permisos, alcance } = req.body;

    db.query('SELECT codigo FROM roles', (err, results) => {
        if (err) return res.status(500).json({ success: false, message: err.message });

        const numerosUsados = results
            .map(r => {
                if (r.codigo && r.codigo.startsWith('ROL')) {
                    const match = r.codigo.match(/\d+/);
                    return match ? parseInt(match[0], 10) : null;
                }
                return null;
            })
            .filter(n => n !== null && n > 0)
            .sort((a, b) => a - b);

        let libre = 1;
        while (numerosUsados.includes(libre)) { libre++; }

        const codigoGenerado = (codigo && String(codigo).trim() !== '' && !codigo.toLowerCase().includes('auto'))
            ? codigo
            : `ROL${String(libre).padStart(2, '0')}`;

        const query = `INSERT INTO roles (codigo, nombre, descripcion, permisos, alcance) VALUES (?, ?, ?, ?, ?)`;
        db.query(query, [codigoGenerado, nombre, descripcion || 'Sin descripción', permisos || 'Lectura/Escritura', alcance || 'Comunal'], (errIns, result) => {
            if (errIns) return res.status(500).json({ success: false, message: errIns.message });
            res.json({ success: true, id: result.insertId, codigo: codigoGenerado });
        });
    });
});

router.put('/roles/:id', protegerRutaAdmin, (req, res) => {
    const { id } = req.params;
    const { codigo, nombre, descripcion, permisos, alcance } = req.body;
    const query = `UPDATE roles SET codigo = ?, nombre = ?, descripcion = ?, permisos = ?, alcance = ? WHERE id_rol = ?`;
    db.query(query, [codigo, nombre, descripcion, permisos, alcance, id], (err) => {
        if (err) return res.status(500).json({ success: false, message: err.message });
        res.json({ success: true });
    });
});

router.delete('/roles/:id', protegerRutaAdmin, (req, res) => {
    const { id } = req.params;
    db.query('DELETE FROM roles WHERE id_rol = ?', [id], (err) => {
        if (err) return res.status(500).json({ success: false, message: err.message });
        res.json({ success: true });
    });
});

module.exports = router;