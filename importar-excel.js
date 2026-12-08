const xlsx = require('xlsx');
const path = require('path');
const { db, DB_NAME } = require('./config/db');

const archivoExcel = path.join(__dirname, 'base datos JJVV sin verificar.xlsx');

function mapearDelegacion(territorioRaw) {
    const t = String(territorioRaw || '').trim().toUpperCase();
    if (t.includes('CENTRO')) return { id: 1, territorio: 'Territorio Casco Histórico y Centro' };
    if (t.includes('CIAS') || t.includes('COMPAÑ')) return { id: 2, territorio: 'Territorio Norte Las Compañías' };
    if (t.includes('PAMPA')) return { id: 3, territorio: 'Territorio Sur La Pampa' };
    if (t.includes('ANTENA') || t.includes('FLORIDA')) return { id: 4, territorio: 'Territorio Oriente Antena - Florida' };
    if (t.includes('MAR')) return { id: 5, territorio: 'Territorio Borde Costero' };
    if (t.includes('RURAL') || t.includes('ALFALFARES')) return { id: 6, territorio: 'Territorio Valle de Elqui y Sectores Rurales' };
    return { id: 1, territorio: 'Territorio Casco Histórico y Centro' };
}

function detectarSubfamilia(nombreRaw) {
    const n = String(nombreRaw || '').toUpperCase();
    if (n.includes('JUNTA DE VECINOS') || n.includes('JJ.VV') || n.includes('JJVV')) {
        return { tipo: 'Organización Territorial', subfamilia: 'Junta de Vecinos' };
    }
    if (n.includes('ADULTO MAYOR')) {
        return { tipo: 'Organización Funcional', subfamilia: 'Club de Adulto Mayor' };
    }
    if (n.includes('DEPORT') || n.includes('FUTBOL') || n.includes('FÚTBOL') || n.includes('TAEKWON') || n.includes('AJEDREZ')) {
        return { tipo: 'Organización Funcional', subfamilia: 'Organización Deportiva' };
    }
    if (n.includes('COMITE') || n.includes('COMITÉ')) {
        return { tipo: 'Organización Funcional', subfamilia: 'Comité de Vecinos / Seguridad / Allegados' };
    }
    return { tipo: 'Organización Funcional', subfamilia: 'Centro de Madres / Cultural / Juvenil' };
}

setTimeout(() => {
    try {
        const workbook = xlsx.readFile(archivoExcel);
        const hoja = workbook.Sheets[workbook.SheetNames[0]];
        const filas = xlsx.utils.sheet_to_json(hoja);

        console.log(`📄 Filas leídas desde Excel: ${filas.length}`);

        // Seleccionar hasta 20 organizaciones por delegación (120 en total) para una visualización ágil
        const contadorPorDelegacion = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0 };
        const registrosAInsertar = [];

        for (const fila of filas) {
            const nombre = String(fila['ORGANIZACIONES'] || '').trim();
            if (!nombre) continue;

            const del = mapearDelegacion(fila['TERRIT. DELEG.']);
            if (contadorPorDelegacion[del.id] >= 20) continue;

            const fam = detectarSubfamilia(nombre);
            const pj = fila['Nº REG. P.J.'] ? `PJ-${String(fila['Nº REG. P.J.']).trim()}` : `OROC-${registrosAInsertar.length + 1}`;
            const direccion = String(fila['DOMICILIO LEGAL '] || fila['DOMICILIO LEGAL'] || 'Sin domicilio registrado').trim();

            registrosAInsertar.push([
                pj,
                nombre,
                fam.tipo,
                fam.subfamilia,
                del.id,
                del.territorio,
                direccion,
                'VIGENTE'
            ]);

            contadorPorDelegacion[del.id]++;
        }

        db.query(`USE \`${DB_NAME}\``, (errUse) => {
            if (errUse) throw errUse;

            const sqlInsert = `
                INSERT IGNORE INTO organizaciones_comunitarias 
                (codigo, nombre, tipo_organizacion, subfamilia, id_delegacion, territorio, direccion, estado)
                VALUES ?
            `;

            db.query(sqlInsert, [registrosAInsertar], (errIns, result) => {
                if (errIns) {
                    console.error('❌ Error al insertar organizaciones:', errIns.message);
                } else {
                    console.log(`✅ ¡Éxito! Se importaron ${result.affectedRows} organizaciones comunitarias reales de La Serena.`);
                }
                process.exit(0);
            });
        });
    } catch (error) {
        console.error('❌ Error leyendo el archivo Excel:', error.message);
        process.exit(1);
    }
}, 1500);