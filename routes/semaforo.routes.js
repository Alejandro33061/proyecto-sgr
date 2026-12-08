const express = require('express');
const router = express.Router();
const { db } = require('../config/db');

router.get('/semaforo', (req, res) => {
    const idTrimestre = parseInt(req.query.id_trimestre || (req.session && req.session.id_trimestre_activo) || 2, 10);

    const sqlTrimestre = 'SELECT * FROM trimestres WHERE id_trimestre = ?';
    db.query(sqlTrimestre, [idTrimestre], (errTrim, resTrim) => {
        if (errTrim) return res.status(500).json({ success: false, message: errTrim.message });
        const trimestre = resTrim && resTrim[0] ? resTrim[0] : { id_trimestre: idTrimestre, nombre: 'Trimestre Actual' };

        const tieneFechasTrim = trimestre.fecha_inicio && trimestre.fecha_fin;
        const filtroAusenciasFecha = tieneFechasTrim ? ' AND a.fecha_inicio <= ? AND a.fecha_fin >= ?' : '';

        const sqlDatos = `
            SELECT 
                d.id_delegacion,
                d.codigo,
                d.nombre AS delegacion,
                d.comuna AS territorio,
                (SELECT COUNT(*) FROM usuarios u WHERE u.delegacion LIKE CONCAT('%', d.nombre, '%') AND UPPER(u.estado) = 'ACTIVO') AS dotacion_activa,
                (SELECT COALESCE(SUM(im.meta_mensual), 0) * 3 
                 FROM items_metas im 
                 WHERE UPPER(im.estado) IN ('VIGENTE', 'ACTIVO')
                   AND (im.delegacion = d.nombre OR im.delegacion LIKE '%Todas%')
                   AND (im.id_trimestre = ? OR im.id_trimestre IS NULL)) AS meta_base_trimestral,
                (SELECT COALESCE(SUM(a.dias_habiles), 0) FROM ausencias_semaforo a WHERE a.delegacion LIKE CONCAT('%', d.nombre, '%') ${filtroAusenciasFecha}) AS dias_ausencia,
                (SELECT COUNT(*) FROM atenciones at WHERE at.delegacion LIKE CONCAT('%', d.nombre, '%') AND (at.id_trimestre = ? OR at.id_trimestre IS NULL OR (at.id_trimestre < ? AND UPPER(at.estado) <> 'REALIZADO')) AND (at.es_gestion_interna = 0 OR at.es_gestion_interna IS NULL)) AS total_atenciones_ciudadanas,
                (SELECT COUNT(*) FROM atenciones at WHERE at.delegacion LIKE CONCAT('%', d.nombre, '%') AND (at.id_trimestre = ? OR at.id_trimestre IS NULL) AND UPPER(at.estado) = 'REALIZADO' AND (at.es_gestion_interna = 0 OR at.es_gestion_interna IS NULL) AND COALESCE(at.puntua_semaforo, 1) = 1 AND LOWER(CONCAT(COALESCE(at.tipo_atencion,''), ' ', COALESCE(at.sub_atencion,''))) NOT LIKE '%reclamo%') AS realizadas_ciudadanas,
                (SELECT COUNT(*) FROM atenciones at WHERE at.delegacion LIKE CONCAT('%', d.nombre, '%') AND (at.id_trimestre = ? OR at.id_trimestre IS NULL) AND LOWER(CONCAT(COALESCE(at.tipo_atencion,''), ' ', COALESCE(at.sub_atencion,''))) LIKE '%reclamo%') AS total_reclamos,
                (SELECT COUNT(*) FROM atenciones at WHERE at.delegacion LIKE CONCAT('%', d.nombre, '%') AND (at.id_trimestre = ? OR at.id_trimestre IS NULL OR (at.id_trimestre < ? AND UPPER(at.estado) <> 'REALIZADO')) AND at.es_carta_compromiso = 1) AS total_cartas,
                (SELECT COUNT(*) FROM atenciones at WHERE at.delegacion LIKE CONCAT('%', d.nombre, '%') AND (at.id_trimestre = ? OR at.id_trimestre IS NULL) AND at.es_carta_compromiso = 1 AND UPPER(at.estado) = 'REALIZADO' AND COALESCE(at.puntua_semaforo, 1) = 1) AS cartas_realizadas,
                (SELECT COUNT(*) FROM atenciones at WHERE at.delegacion LIKE CONCAT('%', d.nombre, '%') AND (at.id_trimestre = ? OR at.id_trimestre IS NULL) AND at.tiene_felicitacion_formal = 1) AS felicitaciones
            FROM delegaciones d
            WHERE UPPER(d.estado) = 'ACTIVO'
            ORDER BY d.id_delegacion ASC
        `;

        const params = [idTrimestre];
        if (tieneFechasTrim) {
            params.push(trimestre.fecha_fin, trimestre.fecha_inicio);
        }
        params.push(
            idTrimestre, idTrimestre,
            idTrimestre,
            idTrimestre,
            idTrimestre, idTrimestre,
            idTrimestre,
            idTrimestre
        );

        db.query(sqlDatos, params, (err, rows) => {
            if (err) {
                console.error('Error SQL Semáforo:', err.message);
                return res.status(500).json({ success: false, message: err.message });
            }

            const sqlMetasItems = `
                SELECT id_item, codigo, nombre, delegacion, tipo_atencion, meta_mensual, ponderacion, id_trimestre
                FROM items_metas
                WHERE UPPER(estado) IN ('VIGENTE', 'ACTIVO')
                  AND (id_trimestre = ? OR id_trimestre IS NULL)
            `;

            db.query(sqlMetasItems, [idTrimestre], (errMetas, metasItems) => {
                const DIAS_HABILES_TRIMESTRE = 63;
                const listaMetas = (!errMetas && Array.isArray(metasItems)) ? metasItems : [];

                const indicadores = rows.map(r => {
                    const dotacion = Math.max(1, r.dotacion_activa || 1);
                    const diasTotalesEquipo = dotacion * DIAS_HABILES_TRIMESTRE;
                    const diasAusentes = Math.min(diasTotalesEquipo - 1, r.dias_ausencia || 0);
                    const factorDisponibilidad = Math.max(0.25, (diasTotalesEquipo - diasAusentes) / diasTotalesEquipo);

                    const metasDelegacion = listaMetas.filter(m =>
                        String(m.delegacion || '').toLowerCase() === String(r.delegacion || '').toLowerCase() ||
                        String(m.delegacion || '').toLowerCase().includes('todas')
                    );

                    const metaBase = r.meta_base_trimestral > 0 ? r.meta_base_trimestral : 15;
                    const metaAjustada = Math.max(1, Math.round(metaBase * factorDisponibilidad));

                    const puntosPositivos = Number(r.realizadas_ciudadanas || 0) + Number(r.felicitaciones || 0);
                    const puntosNegativos = Number(r.total_reclamos || 0);
                    const puntajeNeto = puntosPositivos - puntosNegativos;

                    const porcentaje = Math.max(0, Math.min(120, Math.round((Math.max(0, puntajeNeto) / metaAjustada) * 100)));

                    let colorSemaforo = 'ROJO';
                    let estadoTexto = 'Crítico (< 60%)';
                    if (porcentaje >= 85) {
                        colorSemaforo = 'VERDE';
                        estadoTexto = 'Óptimo (≥ 85%)';
                    } else if (porcentaje >= 60) {
                        colorSemaforo = 'AMARILLO';
                        estadoTexto = 'En Observación (60% - 84%)';
                    }

                    return {
                        ...r,
                        nombre: r.delegacion,
                        comuna: r.territorio || 'La Serena',
                        metas_asignadas: metasDelegacion,
                        cantidad_metas_periodo: metasDelegacion.length,
                        dotacion_activa: dotacion,
                        porcentaje_dotacion: Math.round(factorDisponibilidad * 100),
                        meta_base: metaBase,
                        meta_ajustada: metaAjustada,
                        atenciones_realizadas: Number(r.realizadas_ciudadanas || 0),
                        reclamos_descontados: puntosNegativos,
                        puntaje_neto: puntajeNeto,
                        porcentaje,
                        cumplimiento_pct: porcentaje,
                        color_semaforo: colorSemaforo,
                        estado_texto: estadoTexto
                    };
                });

                res.json({ success: true, trimestre, datos: indicadores, indicadores });
            });
        });
    });
});

router.get('/semaforo/ausencias', (req, res) => {
    const idTrimestre = req.query.id_trimestre || (req.session && req.session.id_trimestre_activo);
    if (idTrimestre) {
        db.query('SELECT * FROM trimestres WHERE id_trimestre = ?', [idTrimestre], (errT, resT) => {
            const trim = resT && resT[0];
            if (trim && trim.fecha_inicio && trim.fecha_fin) {
                const query = `
                    SELECT a.*, u.nombre AS nombre_funcionario, u.rol 
                    FROM ausencias_semaforo a
                    LEFT JOIN usuarios u ON a.id_usuario = u.id_usuario
                    WHERE a.fecha_inicio <= ? AND a.fecha_fin >= ?
                    ORDER BY a.id_ausencia DESC
                `;
                return db.query(query, [trim.fecha_fin, trim.fecha_inicio], (err, results) => {
                    if (err) return res.status(500).json({ success: false, message: err.message });
                    res.json({ success: true, datos: results });
                });
            }
            listarTodasAusencias(res);
        });
    } else {
        listarTodasAusencias(res);
    }
});

function listarTodasAusencias(res) {
    const query = `
        SELECT a.*, u.nombre AS nombre_funcionario, u.rol 
        FROM ausencias_semaforo a
        LEFT JOIN usuarios u ON a.id_usuario = u.id_usuario
        ORDER BY a.id_ausencia DESC
    `;
    db.query(query, (err, results) => {
        if (err) return res.status(500).json({ success: false, message: err.message });
        res.json({ success: true, datos: results });
    });
}

router.post('/semaforo/ausencias', (req, res) => {
    const rolUsuario = ((req.session && req.session.usuario && req.session.usuario.rol) || '').toLowerCase();
    const puedeRegistrarAusencia = rolUsuario.includes('delegado') || rolUsuario.includes('admin') || rolUsuario.includes('coordinador');

    if (req.session && req.session.usuario && !puedeRegistrarAusencia) {
        return res.status(403).json({
            success: false,
            message: 'Solo el Delegado o Administrador puede ingresar días libres, vacaciones o licencias en el Semáforo.'
        });
    }

    const { id_usuario, delegacion, tipo_ausencia, fecha_inicio, fecha_fin, dias_habiles, observacion } = req.body;
    if (!id_usuario || !delegacion || !tipo_ausencia || !fecha_inicio || !fecha_fin) {
        return res.status(400).json({ success: false, message: 'Todos los campos obligatorios de la ausencia son requeridos.' });
    }

    const query = `
        INSERT INTO ausencias_semaforo (id_usuario, delegacion, tipo_ausencia, fecha_inicio, fecha_fin, dias_habiles, observacion)
        VALUES (?, ?, ?, ?, ?, ?, ?)
    `;
    db.query(
        query,
        [id_usuario, delegacion, tipo_ausencia, fecha_inicio, fecha_fin, parseInt(dias_habiles) || 1, observacion || ''],
        (err, result) => {
            if (err) return res.status(500).json({ success: false, message: err.message });
            res.json({ success: true, id: result.insertId, message: 'Ausencia registrada y meta ajustada en el Semáforo.' });
        }
    );
});

router.delete('/semaforo/ausencias/:id', (req, res) => {
    db.query('DELETE FROM ausencias_semaforo WHERE id_ausencia = ?', [req.params.id], (err) => {
        if (err) return res.status(500).json({ success: false, message: err.message });
        res.json({ success: true });
    });
});

module.exports = router;