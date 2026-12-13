const express = require('express');
const router = express.Router();
const path = require('path');
const fs = require('fs');
const multer = require('multer');
const { db } = require('../config/db');
const { protegerRutaAdmin } = require('../middlewares/auth');

const uploadDir = path.join(__dirname, '../public/uploads/atenciones');
if (!fs.existsSync(uploadDir)) {
    fs.mkdirSync(uploadDir, { recursive: true });
}

const storage = multer.diskStorage({
    destination: (req, file, cb) => cb(null, uploadDir),
    filename: (req, file, cb) => {
        const ext = path.extname(file.originalname || '.jpg').toLowerCase();
        cb(null, `atencion-${Date.now()}-${Math.round(Math.random() * 1e6)}${ext}`);
    }
});

const upload = multer({
    storage,
    limits: { fileSize: 5 * 1024 * 1024 },
    fileFilter: (req, file, cb) => {
        if (!file.mimetype || file.mimetype.startsWith('image/')) {
            cb(null, true);
        } else {
            cb(new Error('Solo se permiten archivos de imagen (JPG, PNG, WEBP).'));
        }
    }
});

function parsearImagenes(raw) {
    if (!raw) return [];
    if (Array.isArray(raw)) return raw.filter(Boolean);
    const str = String(raw).trim();
    if (!str) return [];
    if (str.startsWith('[')) {
        try {
            const arr = JSON.parse(str);
            return Array.isArray(arr) ? arr.filter(Boolean) : [];
        } catch (e) {
            return [];
        }
    }
    return [str];
}

function serializarImagenes(arr) {
    const limpias = (arr || []).filter(Boolean);
    return limpias.length > 0 ? JSON.stringify(limpias) : null;
}

function eliminarArchivoFisico(urlRelativa) {
    if (!urlRelativa || typeof urlRelativa !== 'string') return;
    const rutaLimpia = urlRelativa.replace(/^\/+/, '');
    const rutaAbsoluta = path.join(__dirname, '..', rutaLimpia);
    if (rutaAbsoluta.startsWith(uploadDir) && fs.existsSync(rutaAbsoluta)) {
        fs.unlink(rutaAbsoluta, () => {});
    }
}

function validarVentanaSemanal(fechaGestionStr) {
    if (!fechaGestionStr) return { valido: true };
    const hoy = new Date();
    hoy.setHours(0, 0, 0, 0);

    const partes = String(fechaGestionStr).split('-');
    if (partes.length !== 3) return { valido: true };
    const fechaAct = new Date(Number(partes[0]), Number(partes[1]) - 1, Number(partes[2]));
    fechaAct.setHours(0, 0, 0, 0);

    const diaSemanaAct = fechaAct.getDay() === 0 ? 7 : fechaAct.getDay();
    const lunesSemanaAct = new Date(fechaAct);
    lunesSemanaAct.setDate(fechaAct.getDate() - (diaSemanaAct - 1));

    const limiteBloqueoMartes = new Date(lunesSemanaAct);
    limiteBloqueoMartes.setDate(lunesSemanaAct.getDate() + 8);

    if (hoy >= limiteBloqueoMartes) {
        return {
            valido: false,
            message: 'Cierre semanal vencido: las gestiones de la semana pasada cierran el lunes. A partir del martes no se permiten ingresos retroactivos.'
        };
    }
    return { valido: true };
}

function evaluarElegibilidadPuntaje({ solicitante, telefono_solicitante, es_gestion_interna, usuario_responsable }) {
    if (es_gestion_interna == 1 || es_gestion_interna === true || es_gestion_interna === '1') return 0;
    const nom = String(solicitante || '').trim();
    const tel = String(telefono_solicitante || '').trim();
    const resp = String(usuario_responsable || '').trim().toLowerCase();

    if (!nom || nom.toLowerCase() === 's/n' || !tel || tel.toLowerCase() === 's/t') {
        return 0;
    }
    if (nom.toLowerCase().includes('delegado') || (resp && nom.toLowerCase() === resp)) {
        return 0;
    }
    return 1;
}

router.get('/atenciones', (req, res) => {
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 100;
    const offset = (page - 1) * limit;
    const search = req.query.search || '';
    const delegacion = req.query.delegacion || '';
    const estado = req.query.estado || '';
    const tipo = req.query.tipo_atencion || '';
    const soloCartas = req.query.solo_cartas || '';
    const idTrimestreQuery = req.query.id_trimestre;
    const soloArrastre = req.query.solo_arrastre === '1';

    let query = `
        SELECT SQL_CALC_FOUND_ROWS 
            a.*,
            COALESCE(a.id_trimestre_origen, a.id_trimestre) AS id_trimestre_origen_real,
            t_orig.numero_trimestre AS trimestre_origen_numero,
            t_orig.nombre AS trimestre_origen_nombre,
            t_orig.anio AS trimestre_origen_anio
        FROM atenciones a
        LEFT JOIN trimestres t_orig ON COALESCE(a.id_trimestre_origen, a.id_trimestre) = t_orig.id_trimestre
        WHERE 1=1
    `;
    let params = [];

    if (idTrimestreQuery !== 'all') {
        const idTrim = parseInt(idTrimestreQuery || (req.session && req.session.id_trimestre_activo), 10);
        if (!isNaN(idTrim) && idTrim > 0) {
            if (soloArrastre) {
                query += " AND ((a.id_trimestre < ? AND a.estado <> 'REALIZADO') OR (a.id_trimestre = ? AND a.id_trimestre_origen < ?))";
                params.push(idTrim, idTrim, idTrim);
            } else {
                query += " AND (a.id_trimestre = ? OR a.id_trimestre_origen = ? OR a.id_trimestre IS NULL OR (a.id_trimestre < ? AND a.estado <> 'REALIZADO'))";
                params.push(idTrim, idTrim, idTrim);
            }
        }
    }

    if (search) {
        query += ' AND (a.rut LIKE ? OR a.solicitante LIKE ? OR a.telefono_solicitante LIKE ? OR a.tipo_atencion LIKE ? OR a.sub_atencion LIKE ? OR a.usuario_responsable LIKE ? OR a.descripcion LIKE ?)';
        const term = `%${search}%`;
        params.push(term, term, term, term, term, term, term);
    }

    if (delegacion && !delegacion.includes('Todas')) {
        query += ' AND a.delegacion LIKE ?';
        params.push(`%${delegacion}%`);
    }

    if (estado) {
        query += ' AND a.estado = ?';
        params.push(estado);
    }

    if (tipo) {
        query += ' AND a.tipo_atencion = ?';
        params.push(tipo);
    }

    if (soloCartas === '1') {
        query += ' AND a.es_carta_compromiso = 1';
    } else if (soloCartas === '0') {
        query += ' AND (a.es_carta_compromiso = 0 OR a.es_carta_compromiso IS NULL)';
    }

    query += ' ORDER BY a.id_atencion ASC LIMIT ? OFFSET ?';
    params.push(limit, offset);

    db.query(query, params, (err, results) => {
        if (err) return res.status(500).json({ success: false, message: err.message });

        const datosFormateados = (results || []).map(row => {
            const imgs = parsearImagenes(row.imagen_url);
            return {
                ...row,
                imagenes: imgs,
                imagen_aprobada: imgs.length > 0 ? Number(row.imagen_aprobada || 0) : 0
            };
        });

        db.query('SELECT FOUND_ROWS() as total', (errTotal, totalRes) => {
            if (errTotal) return res.status(500).json({ success: false, message: errTotal.message });
            const total = totalRes[0].total;

            res.json({
                success: true,
                datos: datosFormateados,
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

router.post('/atenciones', upload.array('imagen_evidencia', 10), (req, res) => {
    const {
        rut,
        solicitante,
        telefono_solicitante,
        delegacion,
        usuario_responsable,
        tipo_atencion,
        sub_atencion,
        descripcion,
        fecha_gestion,
        estado,
        es_carta_compromiso,
        es_gestion_interna,
        tiene_felicitacion_formal,
        id_trimestre
    } = req.body;

    const nuevasUrls = (req.files || []).map(f => `/public/uploads/atenciones/${f.filename}`);
    const imagenUrlSerializada = serializarImagenes(nuevasUrls);

    const rolUsuario = ((req.session && req.session.usuario && req.session.usuario.rol) || '').toLowerCase();
    const esAdmin = rolUsuario.includes('admin');
    const puedeAprobarFelicitacion = rolUsuario.includes('delegado') || esAdmin || rolUsuario.includes('coordinador');

    const fechaFinal = fecha_gestion || new Date().toISOString().slice(0, 10);

    if (!esAdmin) {
        const checkSemana = validarVentanaSemanal(fechaFinal);
        if (!checkSemana.valido) {
            return res.status(400).json({ success: false, message: checkSemana.message });
        }
    }

    const esCartaBool = es_carta_compromiso == 1 || es_carta_compromiso === true || es_carta_compromiso === '1';
    const esInternaBool = es_gestion_interna == 1 || es_gestion_interna === true || es_gestion_interna === '1';

    if (esCartaBool && !esInternaBool && (!telefono_solicitante || String(telefono_solicitante).trim() === '')) {
        return res.status(400).json({
            success: false,
            message: 'El teléfono de contacto del solicitante es obligatorio para registrar la carta o compromiso.'
        });
    }

    const responsableFinal = usuario_responsable || 'Funcionario General';
    const trimestreFinal = id_trimestre || (req.session && req.session.id_trimestre_activo) || 2;
    const felicitacionFinal = ((tiene_felicitacion_formal == 1 || tiene_felicitacion_formal === true) && puedeAprobarFelicitacion) ? 1 : 0;

    const puntuaFinal = evaluarElegibilidadPuntaje({
        solicitante,
        telefono_solicitante,
        es_gestion_interna: esInternaBool,
        usuario_responsable: responsableFinal
    });

    const sqlCountDiario = 'SELECT COUNT(*) AS totalDia FROM atenciones WHERE usuario_responsable = ? AND fecha_gestion = ?';
    db.query(sqlCountDiario, [responsableFinal, fechaFinal], (errCount, rowsCount) => {
        if (errCount) return res.status(500).json({ success: false, message: errCount.message });

        const totalDia = (rowsCount && rowsCount[0] && rowsCount[0].totalDia) || 0;
        if (!esAdmin && totalDia >= 7) {
            return res.status(400).json({
                success: false,
                message: `Límite diario alcanzado: el funcionario "${responsableFinal}" ya registró 7 actividades para la fecha ${fechaFinal}.`
            });
        }

        const query = `
            INSERT INTO atenciones 
            (rut, solicitante, telefono_solicitante, delegacion, usuario_responsable, tipo_atencion, sub_atencion, descripcion, fecha_gestion, estado, es_carta_compromiso, es_gestion_interna, tiene_felicitacion_formal, puntua_semaforo, id_trimestre, id_trimestre_origen, imagen_url, imagen_aprobada) 
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)
        `;

        db.query(
            query,
            [
                rut || 'S/R',
                solicitante,
                telefono_solicitante || '',
                delegacion || 'Sector Centro',
                responsableFinal,
                tipo_atencion || 'Social',
                sub_atencion || 'Ayuda social',
                descripcion || '',
                fechaFinal,
                estado || 'INGRESADO',
                esCartaBool ? 1 : 0,
                esInternaBool ? 1 : 0,
                felicitacionFinal,
                puntuaFinal,
                trimestreFinal,
                trimestreFinal,
                imagenUrlSerializada
            ],
            (err, result) => {
                if (err) return res.status(500).json({ success: false, message: err.message });
                const avisoPuntaje = puntuaFinal === 0
                    ? ' (Registrado como respaldo sin puntaje en Semáforo por ser gestión interna o faltar nombre/teléfono del usuario).'
                    : '';
                res.json({
                    success: true,
                    id: result.insertId,
                    imagenes: nuevasUrls,
                    puntua_semaforo: puntuaFinal,
                    message: 'Gestión registrada en el tubo correctamente.' + avisoPuntaje
                });
            }
        );
    });
});

router.put('/atenciones/:id', upload.array('imagen_evidencia', 10), (req, res) => {
    const { id } = req.params;
    const {
        rut,
        solicitante,
        telefono_solicitante,
        delegacion,
        usuario_responsable,
        tipo_atencion,
        sub_atencion,
        descripcion,
        fecha_gestion,
        estado,
        es_carta_compromiso,
        es_gestion_interna,
        tiene_felicitacion_formal,
        id_trimestre,
        imagenes_mantener
    } = req.body;

    db.query('SELECT imagen_url, imagen_aprobada FROM atenciones WHERE id_atencion = ?', [id], (errSelect, rowsSelect) => {
        if (errSelect) return res.status(500).json({ success: false, message: errSelect.message });

        const actualesBD = rowsSelect && rowsSelect[0] ? parsearImagenes(rowsSelect[0].imagen_url) : [];
        const aprobActualBD = rowsSelect && rowsSelect[0] ? Number(rowsSelect[0].imagen_aprobada || 0) : 0;
        let conservadas = actualesBD;

        if (imagenes_mantener !== undefined) {
            conservadas = parsearImagenes(imagenes_mantener);
            actualesBD.forEach(url => {
                if (!conservadas.includes(url)) {
                    eliminarArchivoFisico(url);
                }
            });
        }

        const nuevasSubidas = (req.files || []).map(f => `/public/uploads/atenciones/${f.filename}`);
        const listaFinalImagenes = [...conservadas, ...nuevasSubidas];
        const imagenUrlFinal = serializarImagenes(listaFinalImagenes);

        // Si ya no quedan imágenes o se subieron imágenes nuevas, reiniciar estado de aprobación a 0
        const imagenAprobadaFinal = listaFinalImagenes.length === 0 ? 0 : (nuevasSubidas.length > 0 ? 0 : aprobActualBD);

        const rolUsuario = ((req.session && req.session.usuario && req.session.usuario.rol) || '').toLowerCase();
        const puedeAprobarFelicitacion = rolUsuario.includes('delegado') || rolUsuario.includes('admin') || rolUsuario.includes('coordinador');
        const felicitacionFinal = ((tiene_felicitacion_formal == 1 || tiene_felicitacion_formal === true) && puedeAprobarFelicitacion) ? 1 : 0;
        const esCartaBool = es_carta_compromiso == 1 || es_carta_compromiso === true || es_carta_compromiso === '1';
        const esInternaBool = es_gestion_interna == 1 || es_gestion_interna === true || es_gestion_interna === '1';

        const puntuaFinal = evaluarElegibilidadPuntaje({
            solicitante,
            telefono_solicitante,
            es_gestion_interna: esInternaBool,
            usuario_responsable
        });

        const estadoFinal = estado || 'INGRESADO';
        const idTrimActivo = id_trimestre || (req.session && req.session.id_trimestre_activo);

        if (estadoFinal === 'REALIZADO' && idTrimActivo) {
            const query = `
                UPDATE atenciones 
                SET rut=?, solicitante=?, telefono_solicitante=?, delegacion=?, usuario_responsable=?, tipo_atencion=?, sub_atencion=?, descripcion=?, fecha_gestion=COALESCE(?, fecha_gestion), estado=?, es_carta_compromiso=?, es_gestion_interna=?, tiene_felicitacion_formal=?, puntua_semaforo=?, id_trimestre=?, imagen_url=?, imagen_aprobada=?
                WHERE id_atencion=?
            `;

            db.query(
                query,
                [
                    rut,
                    solicitante,
                    telefono_solicitante || '',
                    delegacion,
                    usuario_responsable,
                    tipo_atencion,
                    sub_atencion,
                    descripcion,
                    fecha_gestion || null,
                    estadoFinal,
                    esCartaBool ? 1 : 0,
                    esInternaBool ? 1 : 0,
                    felicitacionFinal,
                    puntuaFinal,
                    idTrimActivo,
                    imagenUrlFinal,
                    imagenAprobadaFinal,
                    id
                ],
                (err) => {
                    if (err) return res.status(500).json({ success: false, message: err.message });
                    res.json({ success: true, imagenes: listaFinalImagenes, imagen_aprobada: imagenAprobadaFinal, message: 'Atención actualizada y cerrada en el trimestre activo.' });
                }
            );
        } else {
            const query = `
                UPDATE atenciones 
                SET rut=?, solicitante=?, telefono_solicitante=?, delegacion=?, usuario_responsable=?, tipo_atencion=?, sub_atencion=?, descripcion=?, fecha_gestion=COALESCE(?, fecha_gestion), estado=?, es_carta_compromiso=?, es_gestion_interna=?, tiene_felicitacion_formal=?, puntua_semaforo=?, imagen_url=?, imagen_aprobada=?
                WHERE id_atencion=?
            `;

            db.query(
                query,
                [
                    rut,
                    solicitante,
                    telefono_solicitante || '',
                    delegacion,
                    usuario_responsable,
                    tipo_atencion,
                    sub_atencion,
                    descripcion,
                    fecha_gestion || null,
                    estadoFinal,
                    esCartaBool ? 1 : 0,
                    esInternaBool ? 1 : 0,
                    felicitacionFinal,
                    puntuaFinal,
                    imagenUrlFinal,
                    imagenAprobadaFinal,
                    id
                ],
                (err) => {
                    if (err) return res.status(500).json({ success: false, message: err.message });
                    res.json({ success: true, imagenes: listaFinalImagenes, imagen_aprobada: imagenAprobadaFinal, message: 'Atención actualizada correctamente.' });
                }
            );
        }
    });
});

// Aprobar o desaprobar evidencia fotográfica (Exclusivo para Delegado)
router.patch('/atenciones/:id/aprobar-imagen', (req, res) => {
    const { id } = req.params;
    const rolUsuario = ((req.session && req.session.usuario && req.session.usuario.rol) || '').toLowerCase();

    if (!rolUsuario.includes('delegado')) {
        return res.status(403).json({
            success: false,
            message: 'Solo el Delegado puede aprobar o desaprobar las imágenes de evidencia.'
        });
    }

    const estadoSolicitado = Number(req.body && req.body.estado);
    const nuevoValor = estadoSolicitado === -1 ? -1 : 1;

    db.query('SELECT imagen_url FROM atenciones WHERE id_atencion = ?', [id], (errSel, rowsSel) => {
        if (errSel) return res.status(500).json({ success: false, message: errSel.message });
        const imgs = rowsSel && rowsSel[0] ? parsearImagenes(rowsSel[0].imagen_url) : [];
        if (imgs.length === 0) {
            return res.status(400).json({ success: false, message: 'Esta atención no tiene imágenes adjuntas.' });
        }

        db.query('UPDATE atenciones SET imagen_aprobada = ? WHERE id_atencion = ?', [nuevoValor, id], (err) => {
            if (err) return res.status(500).json({ success: false, message: err.message });
            res.json({
                success: true,
                imagen_aprobada: nuevoValor,
                message: nuevoValor === 1 ? 'Imagen aprobada correctamente.' : 'Imagen desaprobada.'
            });
        });
    });
});

router.patch('/atenciones/:id/estado', (req, res) => {
    const { id } = req.params;
    const { estado } = req.body;
    const estadosValidos = ['INGRESADO', 'PENDIENTE', 'EN PROCESO', 'REALIZADO'];

    if (!estadosValidos.includes(estado)) {
        return res.status(400).json({ success: false, message: 'Estado de tubo inválido.' });
    }

    const idTrimActivo = (req.body && req.body.id_trimestre) || (req.session && req.session.id_trimestre_activo);

    if (estado === 'REALIZADO' && idTrimActivo) {
        db.query(
            'UPDATE atenciones SET estado = ?, id_trimestre = ? WHERE id_atencion = ?',
            [estado, idTrimActivo, id],
            (err) => {
                if (err) return res.status(500).json({ success: false, message: err.message });
                res.json({ success: true, estado, id_trimestre: idTrimActivo });
            }
        );
    } else {
        db.query('UPDATE atenciones SET estado = ? WHERE id_atencion = ?', [estado, id], (err) => {
            if (err) return res.status(500).json({ success: false, message: err.message });
            res.json({ success: true, estado });
        });
    }
});

router.delete('/atenciones/:id', protegerRutaAdmin, (req, res) => {
    const { id } = req.params;
    db.query('SELECT imagen_url FROM atenciones WHERE id_atencion = ?', [id], (errSel, rowsSel) => {
        if (!errSel && rowsSel && rowsSel[0]) {
            parsearImagenes(rowsSel[0].imagen_url).forEach(eliminarArchivoFisico);
        }
        db.query('DELETE FROM atenciones WHERE id_atencion = ?', [id], (err) => {
            if (err) return res.status(500).json({ success: false, message: err.message });
            res.json({ success: true, message: 'Atención eliminada con éxito.' });
        });
    });
});

module.exports = router;