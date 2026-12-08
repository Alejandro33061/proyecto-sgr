const express = require('express');
const router = express.Router();
const bcrypt = require('bcryptjs');
const { db } = require('../config/db');
const transporter = require('../config/mailer');

// Login de usuario
router.post('/login', (req, res) => {
    const { usuario, password } = req.body;
    db.query(
        'SELECT id_usuario, rut, nombre_usuario, nombre, correo, clave, rol, delegacion, requiere_cambio_clave FROM usuarios WHERE (correo = ? OR nombre_usuario = ?) AND estado = "ACTIVO"',
        [usuario, usuario],
        async (err, results) => {
            if (err) return res.status(500).json({ success: false, message: err.message });
            if (results.length === 0) {
                return res.status(401).json({ success: false, message: 'Usuario o contraseña incorrectos.' });
            }

            const userObj = results[0];
            const esHash = userObj.clave && userObj.clave.startsWith('$2');
            const claveValida = esHash
                ? await bcrypt.compare(password, userObj.clave)
                : password === userObj.clave;

            if (!claveValida) {
                return res.status(401).json({ success: false, message: 'Usuario o contraseña incorrectos.' });
            }

            if (userObj.requiere_cambio_clave === 1) {
                return res.json({
                    success: true,
                    requirePasswordChange: true,
                    correo: userObj.correo,
                    message: 'Debe cambiar su contraseña provisoria antes de acceder al sistema.'
                });
            }

            req.session.usuario = {
                id_usuario: userObj.id_usuario,
                rut: userObj.rut,
                nombre_usuario: userObj.nombre_usuario,
                nombre: userObj.nombre,
                correo: userObj.correo,
                rol: userObj.rol,
                delegacion: userObj.delegacion
            };

            res.json({ success: true, usuario: req.session.usuario });
        }
    );
});

// Cambio de clave en primer ingreso
router.post('/cambiar-clave-primer-ingreso', async (req, res) => {
    const { correo, nuevaClave } = req.body;
    try {
        const claveHasheada = await bcrypt.hash(nuevaClave, 10);
        db.query('UPDATE usuarios SET clave = ?, requiere_cambio_clave = 0 WHERE correo = ?', [claveHasheada, correo], (err) => {
            if (err) return res.status(500).json({ success: false, message: err.message });
            res.json({ success: true, message: 'Contraseña actualizada exitosamente. Inicie sesión nuevamente.' });
        });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
});

// Verificar sesión actual
router.get('/sesion-actual', (req, res) => {
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    res.setHeader('Pragma', 'no-cache');

    if (!req.session || !req.session.usuario) {
        return res.status(401).json({ success: false, message: 'No hay sesión activa' });
    }

    const idUsr = req.session.usuario.id_usuario;
    db.query('SELECT id_usuario, rut, nombre_usuario, nombre, correo, rol, delegacion, estado FROM usuarios WHERE id_usuario = ?', [idUsr], (err, results) => {
        if (err || results.length === 0 || results[0].estado !== 'ACTIVO') {
            req.session.destroy();
            return res.status(401).json({ success: false, message: 'Sesión no válida o usuario desactivado' });
        }

        const userActualizado = results[0];
        req.session.usuario = {
            id_usuario: userActualizado.id_usuario,
            rut: userActualizado.rut,
            nombre_usuario: userActualizado.nombre_usuario,
            nombre: userActualizado.nombre,
            correo: userActualizado.correo,
            rol: userActualizado.rol,
            delegacion: userActualizado.delegacion
        };

        res.json({ success: true, usuario: req.session.usuario });
    });
});

// Cerrar sesión
router.post('/logout', (req, res) => {
    req.session.destroy((err) => {
        if (err) return res.status(500).json({ success: false, message: 'Error al cerrar sesión' });
        res.json({ success: true, message: 'Sesión cerrada correctamente' });
    });
});

// Recuperación Paso 1: Enviar código al correo
router.post('/recuperar-correo', (req, res) => {
    const { correo } = req.body;
    if (!correo || correo.trim() === '') {
        return res.status(400).json({ success: false, message: 'Debe ingresar un correo electrónico o nombre de usuario.' });
    }

    const querySearch = 'SELECT correo, nombre FROM usuarios WHERE (correo = ? OR nombre_usuario = ?) AND estado = "ACTIVO"';
    db.query(querySearch, [correo.trim(), correo.trim()], async (err, results) => {
        if (err) return res.status(500).json({ success: false, message: 'Error interno de la base de datos.' });

        if (results.length === 0) {
            return res.status(404).json({
                success: false,
                message: 'El correo o nombre de usuario ingresado no existe en nuestro sistema.'
            });
        }

        const usuarioEncontrado = results[0];
        const correoDestino = usuarioEncontrado.correo;
        const codigoGenerado = Math.floor(100000 + Math.random() * 900000).toString();

        req.session.recoveryCode = codigoGenerado;
        req.session.recoveryEmail = correoDestino;
        req.session.recoveryVerified = false;

        const mailOptions = {
            from: '"Muni La Serena - SGR" <alejandrocantillanes@gmail.com>',
            to: correoDestino,
            subject: 'Código de Recuperación de Contraseña - SGR',
            html: `
                <div style="font-family: Arial, sans-serif; max-width: 600px; margin: auto; padding: 20px; border: 1px solid #e0e0e0; border-radius: 8px;">
                    <h2 style="color: #8B1E28; margin-bottom: 5px;">Municipalidad de La Serena</h2>
                    <p style="font-size: 1.1em; color: #333;">Hola <strong>${usuarioEncontrado.nombre}</strong>,</p>
                    <p>Has solicitado restablecer tu contraseña en el Sistema SGR.</p>
                    <div style="background-color: #f8f9fa; padding: 15px; border-left: 4px solid #8B1E28; margin: 20px 0; text-align: center;">
                        <span style="font-size: 0.9em; text-transform: uppercase; letter-spacing: 1px; color: #666;">Tu Código de Verificación es:</span><br>
                        <strong style="font-size: 2.2em; letter-spacing: 6px; color: #8B1E28; font-family: monospace;">${codigoGenerado}</strong>
                    </div>
                    <p style="color: #666; font-size: 0.9em;">Este código es de un solo uso. Si no solicitaste este cambio, puedes ignorar este mensaje.</p>
                </div>
            `
        };

        try {
            await transporter.sendMail(mailOptions);
            res.json({
                success: true,
                destino: correoDestino,
                message: `Código enviado con éxito al correo ${correoDestino}.`
            });
        } catch (mailError) {
            console.error('❌ Error enviando mail de recuperación:', mailError);
            res.status(500).json({
                success: false,
                message: `El usuario existe pero ocurrió un error al enviar el correo: ${mailError.message}`
            });
        }
    });
});

// Recuperación Paso 2: Verificar código
router.post('/verificar-codigo-recuperacion', (req, res) => {
    const { codigo } = req.body;
    if (!req.session.recoveryCode || !req.session.recoveryEmail) {
        return res.status(400).json({ success: false, message: 'La sesión de recuperación ha expirado. Solicite un nuevo código.' });
    }

    if (String(codigo).trim() === String(req.session.recoveryCode)) {
        req.session.recoveryVerified = true;
        return res.json({ success: true, message: 'Código verificado correctamente.' });
    } else {
        return res.status(400).json({ success: false, message: 'El código ingresado es incorrecto.' });
    }
});

// Recuperación Paso 3: Cambiar contraseña
router.post('/cambiar-password-recuperado', async (req, res) => {
    const { nuevaClave } = req.body;
    if (!req.session.recoveryVerified || !req.session.recoveryEmail) {
        return res.status(403).json({ success: false, message: 'No has verificado el código de recuperación aún.' });
    }
    const correoTarget = req.session.recoveryEmail;

    try {
        const claveHasheada = await bcrypt.hash(nuevaClave, 10);
        db.query('UPDATE usuarios SET clave = ?, requiere_cambio_clave = 0 WHERE correo = ?', [claveHasheada, correoTarget], (err) => {
            if (err) return res.status(500).json({ success: false, message: err.message });

            delete req.session.recoveryCode;
            delete req.session.recoveryEmail;
            delete req.session.recoveryVerified;

            res.json({ success: true, message: 'Contraseña restablecida exitosamente. Inicie sesión con su nueva clave.' });
        });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
});

module.exports = router;