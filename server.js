const express = require('express');
const cors = require('cors');
const session = require('express-session');
const { db, DB_NAME } = require('./config/db');

// Importar módulos de rutas
const authRoutes = require('./routes/auth.routes');
const delegacionesRolesRoutes = require('./routes/delegaciones-roles.routes');
const usuariosRoutes = require('./routes/usuarios.routes');
const itemsCatalogosRoutes = require('./routes/items-catalogos.routes');
const atencionesRoutes = require('./routes/atenciones.routes');
const trimestresRoutes = require('./routes/trimestres.routes');
const organizacionesRoutes = require('./routes/organizaciones.routes');
const semaforoRoutes = require('./routes/semaforo.routes');

const app = express();
const PORT = process.env.PORT || 3000;
const SESSION_SECRET = process.env.SESSION_SECRET || 'sgr_laserena_secret_key_2026';

app.use(cors({
    origin: function (origin, callback) { return callback(null, true); },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'Cache-Control', 'Pragma']
}));
app.use(express.json());
app.use(session({
    secret: SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
    cookie: { secure: false, maxAge: 8 * 60 * 60 * 1000 }
}));
app.use(express.static(__dirname));

// Asegurar columnas nuevas en la BD real que utiliza Node.js al arrancar
db.query(`USE \`${DB_NAME}\``, (err) => {
    if (!err) {
        db.query("ALTER TABLE atenciones ADD COLUMN imagen_url VARCHAR(255) NULL DEFAULT NULL", () => {});
        db.query("ALTER TABLE atenciones ADD COLUMN imagen_aprobada TINYINT(1) DEFAULT 0", () => {});
        db.query("ALTER TABLE items_metas ADD COLUMN id_trimestre INT NULL DEFAULT NULL", () => {});
        db.query("ALTER TABLE usuarios MODIFY COLUMN clave VARCHAR(255) NOT NULL", () => {});
        db.query("ALTER TABLE usuarios ADD COLUMN requiere_cambio_clave TINYINT(1) DEFAULT 0", () => {});
    }
});

app.use((req, res, next) => {
    db.query(`USE \`${DB_NAME}\``, (err) => {
        if (err) return res.status(500).json({ success: false, message: 'Error al seleccionar la BD' });
        next();
    });
});

// Montar rutas API
app.use('/api', authRoutes);
app.use('/api', delegacionesRolesRoutes);
app.use('/api', usuariosRoutes);
app.use('/api', itemsCatalogosRoutes);
app.use('/api', atencionesRoutes);
app.use('/api', trimestresRoutes);
app.use('/api', organizacionesRoutes);
app.use('/api', semaforoRoutes);

app.listen(PORT, () => {
    console.log(`🚀 Servidor ejecutándose en http://localhost:${PORT}`);
});