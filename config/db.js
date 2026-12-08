const mysql = require('mysql2');

const DB_HOST = process.env.DB_HOST || '127.0.0.1';
const DB_USER = process.env.DB_USER || 'root';
const DB_PASSWORD = process.env.DB_PASSWORD || '';
const DB_NAME = process.env.DB_NAME || 'sgr_laserena';
const DB_PORT = process.env.DB_PORT || 3306;

const db = mysql.createConnection({
    host: DB_HOST,
    user: DB_USER,
    password: DB_PASSWORD,
    port: DB_PORT,
    multipleStatements: true
});

// Función auxiliar con Promesa para asegurar que cada columna exista antes de insertar datos
function agregarColumnaSiNoExiste(tabla, columna, definicion) {
    return new Promise((resolve) => {
        db.query(`SHOW COLUMNS FROM \`${tabla}\` LIKE '${columna}'`, (err, res) => {
            if (!err && (!res || res.length === 0)) {
                db.query(`ALTER TABLE \`${tabla}\` ADD COLUMN \`${columna}\` ${definicion}`, (errAlt) => {
                    if (errAlt) console.error(`❌ Error agregando ${columna} en ${tabla}:`, errAlt.message);
                    else console.log(`✅ Columna '${columna}' agregada a '${tabla}'.`);
                    resolve();
                });
            } else {
                resolve();
            }
        });
    });
}

db.connect((err) => {
    if (err) {
        console.error('❌ Error al conectar con MySQL:', err.message);
        return;
    }
    console.log('✅ Conectado a MySQL exitosamente.');

    const setupSQL = `
        CREATE DATABASE IF NOT EXISTS \`${DB_NAME}\` DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
        USE \`${DB_NAME}\`;

        CREATE TABLE IF NOT EXISTS \`delegaciones\` (
            \`id_delegacion\` INT AUTO_INCREMENT PRIMARY KEY,
            \`codigo\` VARCHAR(20) NOT NULL,
            \`nombre\` VARCHAR(100) NOT NULL,
            \`territorio\` VARCHAR(150) DEFAULT 'Territorio Urbano',
            \`direccion\` VARCHAR(150),
            \`comuna\` VARCHAR(50) DEFAULT 'La Serena',
            \`estado\` VARCHAR(20) DEFAULT 'ACTIVO'
        );

        CREATE TABLE IF NOT EXISTS \`roles\` (
            \`id_rol\` INT AUTO_INCREMENT PRIMARY KEY,
            \`codigo\` VARCHAR(20) DEFAULT NULL,
            \`nombre\` VARCHAR(50) NOT NULL,
            \`descripcion\` TEXT,
            \`permisos\` TEXT,
            \`alcance\` VARCHAR(100)
        );

        CREATE TABLE IF NOT EXISTS \`usuarios\` (
            \`id_usuario\` INT AUTO_INCREMENT PRIMARY KEY,
            \`rut\` VARCHAR(12),
            \`nombre_usuario\` VARCHAR(50) NOT NULL,
            \`nombre\` VARCHAR(100) NOT NULL,
            \`correo\` VARCHAR(100) NOT NULL UNIQUE,
            \`clave\` VARCHAR(255) NOT NULL,
            \`rol\` VARCHAR(50) NOT NULL,
            \`delegacion\` VARCHAR(100) NOT NULL,
            \`estado\` VARCHAR(20) DEFAULT 'ACTIVO',
            \`requiere_cambio_clave\` BOOLEAN DEFAULT 0
        );

        CREATE TABLE IF NOT EXISTS \`items_metas\` (
            \`id_item\` INT AUTO_INCREMENT PRIMARY KEY,
            \`codigo\` VARCHAR(20) NOT NULL,
            \`nombre\` VARCHAR(100) NOT NULL,
            \`descripcion\` TEXT,
            \`meta_mensual\` INT DEFAULT 10,
            \`estado\` VARCHAR(20) DEFAULT 'Vigente'
        );

        CREATE TABLE IF NOT EXISTS \`tipos_atencion\` (
            \`id_tipo\` INT AUTO_INCREMENT PRIMARY KEY,
            \`codigo\` VARCHAR(20) NOT NULL,
            \`nombre\` VARCHAR(100) NOT NULL,
            \`descripcion\` TEXT,
            \`delegacion\` VARCHAR(100) DEFAULT 'Todas (Comunal)',
            \`estado\` VARCHAR(20) DEFAULT 'ACTIVO'
        );

        CREATE TABLE IF NOT EXISTS \`sub_atenciones\` (
            \`id_sub\` INT AUTO_INCREMENT PRIMARY KEY,
            \`codigo\` VARCHAR(20) NOT NULL,
            \`nombre\` VARCHAR(100) NOT NULL,
            \`tipo_asociado\` VARCHAR(100) NOT NULL,
            \`estado\` VARCHAR(20) DEFAULT 'ACTIVO'
        );

        CREATE TABLE IF NOT EXISTS \`trimestres\` (
            \`id_trimestre\` INT AUTO_INCREMENT PRIMARY KEY,
            \`nombre\` VARCHAR(100) NOT NULL,
            \`anio\` INT NOT NULL,
            \`numero_trimestre\` INT NOT NULL,
            \`fecha_inicio\` DATE NOT NULL,
            \`fecha_fin\` DATE NOT NULL,
            \`estado\` VARCHAR(20) DEFAULT 'ACTIVO'
        );

        CREATE TABLE IF NOT EXISTS \`organizaciones_comunitarias\` (
            \`id_organizacion\` INT AUTO_INCREMENT PRIMARY KEY,
            \`codigo\` VARCHAR(25) NOT NULL,
            \`nombre\` VARCHAR(150) NOT NULL,
            \`tipo_organizacion\` VARCHAR(100) NOT NULL,
            \`subfamilia\` VARCHAR(100) DEFAULT 'Junta de Vecinos',
            \`id_delegacion\` INT NOT NULL,
            \`territorio\` VARCHAR(150),
            \`direccion\` VARCHAR(150),
            \`estado\` VARCHAR(20) DEFAULT 'VIGENTE'
        );

        CREATE TABLE IF NOT EXISTS \`directiva_organizacion\` (
            \`id_directiva\` INT AUTO_INCREMENT PRIMARY KEY,
            \`id_organizacion\` INT NOT NULL,
            \`cargo\` ENUM('Presidente', 'Secretario', 'Tesorero') NOT NULL,
            \`rut\` VARCHAR(12) NOT NULL,
            \`nombre\` VARCHAR(120) NOT NULL,
            \`telefono\` VARCHAR(30),
            \`correo\` VARCHAR(100),
            \`estado\` VARCHAR(20) DEFAULT 'ACTIVO'
        );

        CREATE TABLE IF NOT EXISTS \`ausencias_semaforo\` (
            \`id_ausencia\` INT AUTO_INCREMENT PRIMARY KEY,
            \`id_usuario\` INT NOT NULL,
            \`delegacion\` VARCHAR(100) NOT NULL,
            \`tipo_ausencia\` ENUM('Dia Libre', 'Vacaciones', 'Dia Administrativo', 'Licencia Medica') NOT NULL,
            \`fecha_inicio\` DATE NOT NULL,
            \`fecha_fin\` DATE NOT NULL,
            \`dias_habiles\` INT DEFAULT 1,
            \`observacion\` TEXT
        );

        CREATE TABLE IF NOT EXISTS \`atenciones\` (
            \`id_atencion\` INT AUTO_INCREMENT PRIMARY KEY,
            \`rut\` VARCHAR(12) NOT NULL,
            \`solicitante\` VARCHAR(100) NOT NULL,
            \`telefono_solicitante\` VARCHAR(30),
            \`fecha_registro\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            \`delegacion\` VARCHAR(100) NOT NULL,
            \`usuario_responsable\` VARCHAR(100) NOT NULL,
            \`tipo_atencion\` VARCHAR(100) NOT NULL,
            \`sub_atencion\` VARCHAR(100) NOT NULL,
            \`descripcion\` TEXT,
            \`estado\` VARCHAR(20) DEFAULT 'INGRESADO',
            \`es_carta_compromiso\` BOOLEAN DEFAULT 0,
            \`es_gestion_interna\` BOOLEAN DEFAULT 0,
            \`tiene_felicitacion_formal\` BOOLEAN DEFAULT 0,
            \`id_trimestre\` INT DEFAULT 1
        );
    `;

    db.query(setupSQL, async (errSetup) => {
        if (errSetup) {
            console.error('❌ Error en el Setup SQL:', errSetup.message);
            return;
        }

        // Esperar a que todas las migraciones terminen antes de insertar registros
        await Promise.all([
            agregarColumnaSiNoExiste('delegaciones', 'territorio', "VARCHAR(150) DEFAULT 'Territorio Urbano'"),
            agregarColumnaSiNoExiste('tipos_atencion', 'delegacion', "VARCHAR(100) DEFAULT 'Todas (Comunal)'"),
            agregarColumnaSiNoExiste('items_metas', 'meta_mensual', "INT DEFAULT 10"),
            agregarColumnaSiNoExiste('atenciones', 'telefono_solicitante', "VARCHAR(30)"),
            agregarColumnaSiNoExiste('atenciones', 'es_carta_compromiso', "BOOLEAN DEFAULT 0"),
            agregarColumnaSiNoExiste('atenciones', 'es_gestion_interna', "BOOLEAN DEFAULT 0"),
            agregarColumnaSiNoExiste('atenciones', 'tiene_felicitacion_formal', "BOOLEAN DEFAULT 0"),
            agregarColumnaSiNoExiste('atenciones', 'id_trimestre', "INT DEFAULT 1"),
            agregarColumnaSiNoExiste('trimestres', 'nombre', "VARCHAR(100) NOT NULL DEFAULT 'Trimestre'"),
            agregarColumnaSiNoExiste('trimestres', 'anio', "INT NOT NULL DEFAULT 2026"),
            agregarColumnaSiNoExiste('trimestres', 'numero_trimestre', "INT NOT NULL DEFAULT 4"),
            agregarColumnaSiNoExiste('trimestres', 'fecha_inicio', "DATE DEFAULT '2026-10-01'"),
            agregarColumnaSiNoExiste('trimestres', 'fecha_fin', "DATE DEFAULT '2026-12-31'"),
            agregarColumnaSiNoExiste('trimestres', 'estado', "VARCHAR(20) DEFAULT 'ACTIVO'")
        ]);

        const insertsSQL = `
            INSERT IGNORE INTO \`delegaciones\` (\`id_delegacion\`, \`codigo\`, \`nombre\`, \`territorio\`, \`direccion\`, \`comuna\`, \`estado\`) VALUES
            (1, 'DEL-001', 'Sector Centro', 'Territorio Casco Histórico y Centro', 'Prat 451', 'La Serena', 'ACTIVO'),
            (2, 'DEL-002', 'Las Compañías', 'Territorio Norte Las Compañías', 'Esmeralda 1805', 'La Serena', 'ACTIVO'),
            (3, 'DEL-003', 'La Pampa', 'Territorio Sur La Pampa', 'Larraín Alcalde 3500', 'La Serena', 'ACTIVO'),
            (4, 'DEL-004', 'La Antena / La Florida', 'Territorio Oriente Antena - Florida', '18 de Septiembre 120', 'La Serena', 'ACTIVO'),
            (5, 'DEL-005', 'Avenida del Mar', 'Territorio Borde Costero', 'Av. del Mar 2000', 'La Serena', 'ACTIVO'),
            (6, 'DEL-006', 'Rural', 'Territorio Valle de Elqui y Sectores Rurales', 'Camino Lambert Km 5', 'La Serena', 'ACTIVO');

            INSERT IGNORE INTO \`trimestres\` (\`id_trimestre\`, \`nombre\`, \`anio\`, \`numero_trimestre\`, \`fecha_inicio\`, \`fecha_fin\`, \`estado\`) VALUES
            (1, 'Trimestre 3 (Julio - Septiembre 2026)', 2026, 3, '2026-07-01', '2026-09-30', 'CERRADO'),
            (2, 'Trimestre 4 (Octubre - Diciembre 2026)', 2026, 4, '2026-10-01', '2026-12-31', 'ACTIVO');

            INSERT IGNORE INTO \`roles\` (\`id_rol\`, \`codigo\`, \`nombre\`, \`descripcion\`, \`permisos\`, \`alcance\`) VALUES
            (1, 'ROL01', 'Superadministrador', 'Control total comunal y administración de sistema', 'Crear, Leer, Editar, Eliminar', 'Comunal Completo'),
            (2, 'ROL02', 'Coordinador', 'Coordinación comunal y asignación de tareas', 'Crear, Leer, Editar, Eliminar', 'Comunal Completo'),
            (3, 'ROL03', 'Delegado', 'Representante directo de alcaldía en su territorio', 'Crear, Leer, Editar, Aprobar Felicitaciones y Semáforo', 'Delegación Asignada'),
            (4, 'ROL04', 'Gestor Social', 'Atención de casos vulnerables, visitas en terreno y acciones comunitarias', 'Crear, Leer, Editar Atenciones', 'Delegación Asignada'),
            (5, 'ROL05', 'Apoyo Administrativo', 'Gestión documental, agenda, registro SGR y atención de público', 'Crear, Leer, Editar Atenciones', 'Delegación Asignada'),
            (6, 'ROL06', 'Organizaciones Comunitarias', 'Registro OROC, asesoría JJVV y organizaciones funcionales (Leyes 19.418 y 20.500)', 'Crear, Leer, Editar Organizaciones y Atenciones', 'Delegación Asignada'),
            (7, 'ROL07', 'Gestor de Compras y Proyectos', 'Tramitación de adquisiciones, POA y especificaciones técnicas', 'Crear, Leer Atenciones', 'Delegación Asignada'),
            (8, 'ROL08', 'Gestión y Planificación', 'Monitoreo de matriz SGR, indicadores clave y coordinación interna', 'Crear, Leer, Editar, Ver Indicadores', 'Delegación Asignada'),
            (9, 'ROL09', 'Coordinador de Servicios Comunitarios', 'Operativos de limpieza, aseo, ornato, cuadrillas y BNUP', 'Crear, Leer, Editar Atenciones', 'Delegación Asignada');

            INSERT IGNORE INTO \`usuarios\` (\`id_usuario\`, \`rut\`, \`nombre_usuario\`, \`nombre\`, \`correo\`, \`clave\`, \`rol\`, \`delegacion\`, \`estado\`, \`requiere_cambio_clave\`) VALUES
            (1, '11111111-1', 'admin', 'Administrador General', 'admin@laserena.cl', 'Admin1234!', 'Superadministrador', 'DEL-001 | Sector Centro', 'ACTIVO', 0),
            (2, '12345678-9', 'alan.vk', 'Alan Von Kretschmann', 'alan.vk@laserena.cl', 'Delegado1234!', 'Delegado', 'DEL-001 | Sector Centro', 'ACTIVO', 0);

            INSERT IGNORE INTO \`items_metas\` (\`id_item\`, \`codigo\`, \`nombre\`, \`descripcion\`, \`meta_mensual\`, \`estado\`) VALUES
            (1, 'MET-2026-01', 'Respuesta Rápida', 'Atención de urgencias en menos de 48 horas', 15, 'Vigente');

            INSERT IGNORE INTO \`tipos_atencion\` (\`id_tipo\`, \`codigo\`, \`nombre\`, \`descripcion\`, \`delegacion\`, \`estado\`) VALUES
            (1, 'TAT-01', 'Social', 'Apoyo social y beneficios comunitarios', 'Todas (Comunal)', 'ACTIVO'),
            (2, 'TAT-02', 'Salud', 'Orientación y apoyo en salud comunal', 'Todas (Comunal)', 'ACTIVO'),
            (3, 'TAT-03', 'Educación', 'Apoyo escolar y becas municipales', 'Todas (Comunal)', 'ACTIVO');

            INSERT IGNORE INTO \`sub_atenciones\` (\`id_sub\`, \`codigo\`, \`nombre\`, \`tipo_asociado\`, \`estado\`) VALUES
            (1, 'SAT-0101', 'Ayuda social', 'Social', 'ACTIVO'),
            (2, 'SAT-0201', 'Consulta médica', 'Salud', 'ACTIVO'),
            (3, 'SAT-0301', 'Beca municipal', 'Educación', 'ACTIVO');
        `;

        db.query(insertsSQL, (errInserts) => {
            if (errInserts) console.error('❌ Error cargando datos iniciales:', errInserts.message);
            else console.log('✅ Base de datos, migraciones y 9 perfiles de cargo listos.');
        });
    });
});

module.exports = { db, DB_NAME };