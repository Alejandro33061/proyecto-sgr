const express = require('express');
const router = express.Router();
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const { db } = require('../config/db');
const transporter = require('../config/mailer');
const { protegerRutaAdmin } = require('../middlewares/auth');

const EMAIL_REGEX = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;

// Jerarquía de cargos municipales (mayor número = mayor rango)
function obtenerNivelCargoUsuario(rol) {
    const r = String(rol || '').trim().toLowerCase();
    if (r.includes('superadmin') || r.includes('admin')) return 6;
    if (r.includes('delegado')) return 5;
    if (r.includes('coordinador') || r.includes('planificación') || r.includes('planificacion')) return 4;
    if (r.includes('gestor')) return 3;
    if (r.includes('organizaciones')) return 2;
    return 1; // Apoyo Administrativo u operativos base
}

function normalizarRut(rut) {
    return String(rut || '').replace(/[.\-\s]/g, '').toUpperCase();
}

function validarIncompatibilidadDelegacionUsuario(rut, nuevaDelegacion, nuevoRol, idUsuarioExcluir, callback) {
    const rutLimpio = normalizarRut(rut);
    // Ignorar RUT genérico de prueba si existiera
    if (!rutLimpio || rutLimpio === '123456789') return callback(null);

    const nivelNuevo = obtenerNivelCargoUsuario(nuevoRol);
    const delNuevaNorm = String(nuevaDelegacion || '').trim().toLowerCase();

    let sql = `
        SELECT id_usuario, nombre, rol, delegacion 
        FROM usuarios 
        WHERE estado = 'ACTIVO'
          AND REPLACE(REPLACE(REPLACE(UPPER(rut), '.', ''), '-', ''), ' ', '') = ?
    `;
    const params = [rutLimpio];

    if (idUsuarioExcluir) {
        sql += ' AND id_usuario != ?';
        params.push(idUsuarioExcluir);
    }

    db.query(sql, params, (err, rows) => {
        if (err) return callback(err);
        if (!rows || rows.length === 0) return callback(null);

        for (const existente of rows) {
            const delExistenteNorm = String(existente.delegacion || '').trim().toLowerCase();
            // Si es una delegación distinta
            if (delExistenteNorm !== delNuevaNorm) {
                const nivelExistente = obtenerNivelCargoUsuario(existente.rol);
                // No puede tener igual o mayor rango en otra delegación
                if (nivelNuevo >= nivelExistente) {
                    return callback(null, {
                        bloqueado: true,
                        mensaje: `Incompatibilidad de rango: El RUT ${rut} ya está registrado como "${existente.rol}" en "${existente.delegacion}". En otra delegación solo puede registrarse con un cargo de rango inferior.`
                    });
                }
            }
        }
        return callback(null, { bloqueado: false });
    });
}

router.get('/usuarios', (req, res) => {
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 10;
    const offset = (page - 1) * limit;
    const search = req.query.search || '';
    const estado = req.query.estado || '';

    let query = 'SELECT SQL_CALC_FOUND_ROWS id_usuario, rut, nombre_usuario, nombre, correo, rol, delegacion, estado, requiere_cambio_clave FROM usuarios WHERE 1=1';
    let params = [];

    if (search) {
        query += ' AND (nombre LIKE ? OR correo LIKE ? OR rol LIKE ? OR nombre_usuario LIKE ? OR rut LIKE ?)';
        params.push(`%${search}%`, `%${search}%`, `%${search}%`, `%${search}%`, `%${search}%`);
    }
    if (estado) {
        query += ' AND estado = ?';
        params.push(estado);
    }

    query += ' ORDER BY id_usuario ASC LIMIT ? OFFSET ?';
    params.push(limit, offset);

    db.query(query, params, (err, results) => {
        if (err) return res.status(500).json({ success: false, message: err.message });

        db.query('SELECT FOUND_ROWS() as total', (errTotal, totalRes) => {
            if (errTotal) return res.status(500).json({ success: false, message: errTotal.message });
            const total = totalRes[0].total;

            res.json({
                success: true,
                usuarios: results,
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

router.post('/usuarios', protegerRutaAdmin, (req, res) => {
    const { rut, nombre_usuario, nombre, correo, rol, delegacion } = req.body;

    if (!correo || !EMAIL_REGEX.test(correo.trim())) {
        return res.status(400).json({ success: false, message: 'El formato del correo electrónico es inválido.' });
    }

    validarIncompatibilidadDelegacionUsuario(rut, delegacion, rol, null, async (errVal, resultadoVal) => {
        if (errVal) return res.status(500).json({ success: false, message: errVal.message });
        if (resultadoVal && resultadoVal.bloqueado) {
            return res.status(400).json({ success: false, message: resultadoVal.mensaje });
        }

        try {
            const claveProvisoria = crypto.randomBytes(4).toString('hex');
            const claveHasheada = await bcrypt.hash(claveProvisoria, 10);

            db.query(
                'INSERT INTO usuarios (rut, nombre_usuario, nombre, correo, clave, rol, delegacion, estado, requiere_cambio_clave) VALUES (?, ?, ?, ?, ?, ?, ?, "ACTIVO", 1)',
                [rut || '12345678-9', nombre_usuario, nombre, correo.trim(), claveHasheada, rol, delegacion],
                async (err, result) => {
                    if (err) return res.status(500).json({ success: false, message: 'El correo o nombre de usuario ya existe.' });

                    const mailOptions = {
                        from: '"Muni La Serena - SGR" <alejandrocantillanes@gmail.com>',
                        to: correo.trim(),
                        subject: 'Credenciales de Acceso - Sistema SGR',
                        html: `
                            <div style="font-family: Arial, sans-serif; max-width: 600px; margin: auto; padding: 20px; border: 1px solid #e0e0e0; border-radius: 8px;">
                                <h2 style="color: #8B1E28;">Municipalidad de La Serena</h2>
                                <p>Estimado/a <strong>${nombre}</strong>,</p>
                                <p>Se ha creado exitosamente su cuenta de acceso para el <strong>Sistema SGR</strong>.</p>
                                <div style="background-color: #f8f9fa; padding: 15px; border-left: 4px solid #8B1E28; margin: 20px 0;">
                                    <p style="margin: 0;"><strong>Usuario:</strong> ${correo.trim()}</p>
                                    <p style="margin: 5px 0 0 0;"><strong>Clave Provisoria:</strong> <span style="font-family: monospace; font-size: 1.1em; color: #8B1E28;">${claveProvisoria}</span></p>
                                </div>
                                <p><em>Nota: Deberá cambiar esta contraseña obligatoriamente al iniciar sesión.</em></p>
                            </div>
                        `
                    };

                    try {
                        await transporter.sendMail(mailOptions);
                        res.json({ success: true, id: result.insertId, message: 'Usuario creado y correo enviado.' });
                    } catch (mailError) {
                        console.error('❌ Error enviando mail:', mailError);
                        res.json({ success: true, id: result.insertId, message: 'Usuario creado pero falló el envío del correo.' });
                    }
                }
            );
        } catch (hashError) {
            return res.status(500).json({ success: false, message: 'Error al encriptar la clave provisoria.' });
        }
    });
});

router.put('/usuarios/:id', protegerRutaAdmin, (req, res) => {
    const { id } = req.params;
    const { rut, nombre_usuario, nombre, correo, rol, delegacion, estado } = req.body;

    if (!correo || !EMAIL_REGEX.test(correo.trim())) {
        return res.status(400).json({ success: false, message: 'El formato del correo es inválido.' });
    }

    const estadoFinal = estado || 'ACTIVO';

    const ejecutarUpdate = () => {
        const query = `UPDATE usuarios SET rut=?, nombre_usuario=?, nombre=?, correo=?, rol=?, delegacion=?, estado=? WHERE id_usuario=?`;

        db.query(query, [rut, nombre_usuario, nombre, correo.trim(), rol, delegacion, estadoFinal, id], (err) => {
            if (err) return res.status(500).json({ success: false, message: err.message });

            if (req.session && req.session.usuario && String(req.session.usuario.id_usuario) === String(id)) {
                req.session.usuario.rol = rol;
                req.session.usuario.nombre = nombre;
                req.session.usuario.correo = correo;
                req.session.usuario.delegacion = delegacion;
            }

            res.json({ success: true });
        });
    };

    if (estadoFinal !== 'ACTIVO') {
        return ejecutarUpdate();
    }

    validarIncompatibilidadDelegacionUsuario(rut, delegacion, rol, id, (errVal, resultadoVal) => {
        if (errVal) return res.status(500).json({ success: false, message: errVal.message });
        if (resultadoVal && resultadoVal.bloqueado) {
            return res.status(400).json({ success: false, message: resultadoVal.mensaje });
        }
        ejecutarUpdate();
    });
});

router.delete('/usuarios/:id', protegerRutaAdmin, (req, res) => {
    const { id } = req.params;

    if (req.session && req.session.usuario && String(req.session.usuario.id_usuario) === String(id)) {
        return res.status(400).json({ success: false, message: 'No puedes eliminar tu propia cuenta.' });
    }

    db.query('DELETE FROM usuarios WHERE id_usuario = ?', [id], (err) => {
        if (err) return res.status(500).json({ success: false, message: err.message });
        res.json({ success: true });
    });
});

module.exports = router;
