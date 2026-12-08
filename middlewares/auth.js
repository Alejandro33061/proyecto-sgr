function esAdmin(rol) {
    if (!rol) return false;
    const r = rol.toLowerCase();
    return r.includes('admin') || r.includes('superadmin') || r.includes('coordinador');
}

function protegerRutaAdmin(req, res, next) {
    const rolSesion = req.session.usuario ? req.session.usuario.rol : null;
    if (!req.session.usuario || !esAdmin(rolSesion)) {
        return res.status(403).json({ 
            success: false, 
            message: 'Acceso denegado: Se requieren permisos de Administrador o Coordinador.' 
        });
    }
    next();
}

module.exports = { esAdmin, protegerRutaAdmin };