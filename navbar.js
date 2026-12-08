// --- 1. CONFIGURACIÓN VISUAL Y TRANSICIÓN SUAVE ENTRE PESTAÑAS ---
(function configurarEstiloNavegacion() {
    if (!document.querySelector('meta[name="color-scheme"]')) {
        const meta = document.createElement('meta');
        meta.name = 'color-scheme';
        meta.content = 'only light';
        document.head.appendChild(meta);
    }
    const style = document.createElement('style');
    style.innerHTML = `
        html, body { background-color: #f4f6f9 !important; color-scheme: only light !important; }
        body { opacity: 1; transition: opacity 0.12s ease-in-out; }
        body.sgr-saliendo { opacity: 0.72; }
        #navPublicMenu .nav-link-item { white-space: nowrap; font-size: 0.84rem !important; padding: 5px 8px !important; }
    `;
    document.head.appendChild(style);

    document.addEventListener('click', (e) => {
        const link = e.target.closest('a[href$=".html"]');
        if (link && !link.target && link.href.startsWith(window.location.origin)) {
            document.body.classList.add('sgr-saliendo');
        }
    });
})();

let cacheTrimestresGlobal = null;
try {
    cacheTrimestresGlobal = JSON.parse(sessionStorage.getItem('sgr_trimestres_cache'));
} catch (e) {}

function usuarioPuedeGestionarTrimestres(usr) {
    if (!usr) {
        try {
            usr = JSON.parse(localStorage.getItem('sgr_user'));
        } catch (e) {}
    }
    if (!usr || !usr.rol) return false;
    const rolLower = usr.rol.trim().toLowerCase();
    return rolLower.includes('admin') || rolLower.includes('superadmin') || rolLower.includes('coordinador');
}

// --- CONTROL VISUAL DE PERMISOS DE BOTONES POR ROL ---
let observerPermisosActivo = false;

function ejecutarOcultamientoBotonesPorRol(usr) {
    if (!usr) {
        try {
            usr = JSON.parse(localStorage.getItem('sgr_user'));
        } catch (e) {}
    }
    if (!usr || !usr.rol) return;

    const esAdminOCoord = usuarioPuedeGestionarTrimestres(usr);
    if (esAdminOCoord) return;

    const ruta = window.location.pathname.toLowerCase();
    const esCatalogoSoloLectura = ruta.includes('tipo') || ruta.includes('sub');
    const esGestionSinBorrar = ruta.includes('dashboard') || ruta.includes('gestion') || ruta.includes('atencion');

    if (!esCatalogoSoloLectura && !esGestionSinBorrar) return;

    const limpiarDOM = () => {
        if (esCatalogoSoloLectura) {
            document.querySelectorAll('button').forEach(btn => {
                const txt = btn.textContent.trim().toLowerCase();
                const fn = (btn.getAttribute('onclick') || '').toLowerCase();
                if (
                    txt.includes('nuevo') ||
                    txt === 'editar' ||
                    txt === 'eliminar' ||
                    fn.includes('nuevo') ||
                    fn.includes('editar') ||
                    fn.includes('eliminar')
                ) {
                    btn.style.display = 'none';
                }
            });

            document.querySelectorAll('table th').forEach(th => {
                if (th.textContent.trim().toLowerCase() === 'acciones') {
                    th.style.display = 'none';
                }
            });

            document.querySelectorAll('table tbody tr').forEach(tr => {
                const ultimaCelda = tr.lastElementChild;
                if (ultimaCelda && ultimaCelda.querySelectorAll('button').length > 0) {
                    const visibles = Array.from(ultimaCelda.querySelectorAll('button')).filter(b => b.style.display !== 'none');
                    if (visibles.length === 0) {
                        ultimaCelda.style.display = 'none';
                    }
                }
            });
        }

        if (esGestionSinBorrar) {
            document.querySelectorAll('button').forEach(btn => {
                const txt = btn.textContent.trim().toLowerCase();
                const fn = (btn.getAttribute('onclick') || '').toLowerCase();
                if (txt === 'eliminar' || fn.includes('eliminar')) {
                    btn.style.display = 'none';
                }
            });
        }
    };

    limpiarDOM();

    if (!observerPermisosActivo && document.body) {
        observerPermisosActivo = true;
        const observer = new MutationObserver(() => limpiarDOM());
        observer.observe(document.body, { childList: true, subtree: true });
    }
}

function pintarOpcionesTrimestre(data) {
    const sel = document.getElementById('selectorTrimestreGlobal');
    if (!sel || !data || !data.success || !data.datos) return;

    sel.innerHTML = '';
    const selOrig = document.getElementById('trimOrigen');
    const selDest = document.getElementById('trimDestino');
    if (selOrig) selOrig.innerHTML = '';
    if (selDest) selDest.innerHTML = '';

    data.datos.forEach(t => {
        const selected = String(t.id_trimestre) === String(data.trimestreActualId) ? 'selected' : '';
        const etiqueta = `${t.nombre} [${t.estado}]`;
        sel.innerHTML += `<option value="${t.id_trimestre}" ${selected}>📅 ${etiqueta}</option>`;
        if (selOrig) selOrig.innerHTML += `<option value="${t.id_trimestre}">${etiqueta}</option>`;
        if (selDest) selDest.innerHTML += `<option value="${t.id_trimestre}">${etiqueta}</option>`;
    });
}

function controlarVisibilidadEngranajeTrimestres(esAdmin) {
    const navbarContainer = document.getElementById('navbar-container');
    if (!navbarContainer) return;

    // 1. Buscar por ID explícito si existe
    const btnPorId = document.getElementById('btnConfigTrimestres');
    if (btnPorId) {
        btnPorId.style.display = esAdmin ? '' : 'none';
    }

    // 2. Buscar cualquier botón en el navbar que abra el modal de trimestres (engranaje)
    navbarContainer.querySelectorAll('button, a').forEach(el => {
        const onclickAttr = (el.getAttribute('onclick') || '').toLowerCase();
        const targetAttr = (el.getAttribute('data-bs-target') || '').toLowerCase();
        if (onclickAttr.includes('abrirmodaltrimestres') || targetAttr.includes('modalconfigtrimestres')) {
            el.style.display = esAdmin ? '' : 'none';
        }
    });
}

function aplicarDatosUsuarioEnHeader(usr) {
    if (!usr) return;
    const elNombre = document.getElementById('usrHeaderNombre');
    const elRol = document.getElementById('usrHeaderRol');
    const elDelegacion = document.getElementById('usrHeaderDelegacion');

    if (elNombre) elNombre.textContent = usr.nombre || usr.nombre_usuario;
    if (elRol) elRol.textContent = usr.rol;
    if (elDelegacion) elDelegacion.textContent = usr.delegacion || 'DEL-001 | Sector Centro';

    const esAdmin = usuarioPuedeGestionarTrimestres(usr);
    const modulosPrivados = ['nav-delegaciones', 'nav-roles', 'nav-usuarios', 'nav-items'];

    modulosPrivados.forEach(id => {
        const item = document.getElementById(id);
        if (item) item.style.display = esAdmin ? 'block' : 'none';
    });

    // Mostrar el engranaje de gestión de trimestres solo a Administrador / Coordinador
    controlarVisibilidadEngranajeTrimestres(esAdmin);

    // Ajustar destino del logo principal según el primer módulo disponible para el rol
    const brandLink = document.getElementById('brandLogoLink');
    if (brandLink) {
        brandLink.href = esAdmin ? 'delegaciones.html' : 'organizaciones.html';
    }

    // Aplicar ocultamiento de botones no autorizados según rol
    ejecutarOcultamientoBotonesPorRol(usr);
}

function marcarBotonActivoGlobal() {
    let paginaActual = window.location.pathname.split("/").pop();
    if (!paginaActual || paginaActual === '') paginaActual = 'delegaciones.html';

    const enlaces = document.querySelectorAll('#navPublicMenu .nav-link-item');
    enlaces.forEach(enlace => {
        const href = enlace.getAttribute('href');
        if (href && paginaActual.includes(href)) {
            enlace.classList.add('activo-fijo');
        } else {
            enlace.classList.remove('activo-fijo');
        }
    });
}

function hidratarNavbarCompleto() {
    marcarBotonActivoGlobal();
    try {
        const usrCache = JSON.parse(localStorage.getItem('sgr_user'));
        if (usrCache) {
            aplicarDatosUsuarioEnHeader(usrCache);
        } else {
            // Si aún no hay usuario en caché, ocultar preventivamente el engranaje hasta validar sesión
            controlarVisibilidadEngranajeTrimestres(false);
        }
    } catch (e) {
        controlarVisibilidadEngranajeTrimestres(false);
    }
    if (cacheTrimestresGlobal) {
        pintarOpcionesTrimestre(cacheTrimestresGlobal);
    }
}

function cargarNavbarGlobal() {
    const navbarContainer = document.getElementById('navbar-container');
    if (!navbarContainer) return;

    const htmlCache = sessionStorage.getItem('sgr_navbar_html');
    if (htmlCache) {
        navbarContainer.innerHTML = htmlCache;
        hidratarNavbarCompleto();
    }

    fetch('navbar.html')
        .then(res => res.text())
        .then(html => {
            sessionStorage.setItem('sgr_navbar_html', html);
            navbarContainer.innerHTML = html;
            hidratarNavbarCompleto();
            inicializarTrimestresNavbar();
            sincronizarSesionYNavbarGlobal();
        })
        .catch(err => console.error('Error al cargar navbar.html:', err));
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', cargarNavbarGlobal);
} else {
    cargarNavbarGlobal();
}

async function sincronizarSesionYNavbarGlobal() {
    const API = window.location.protocol.startsWith('http')
        ? `${window.location.origin}/api`
        : 'http://localhost:3000/api';

    const paginaActual = window.location.pathname.split("/").pop();

    try {
        const response = await fetch(`${API}/sesion-actual?t=${new Date().getTime()}`, {
            method: 'GET',
            credentials: 'include',
            headers: {
                'Cache-Control': 'no-cache, no-store, must-revalidate',
                'Pragma': 'no-cache'
            }
        });

        if (!response.ok) {
            if (!paginaActual.includes('index.html') && !paginaActual.includes('recuperar.html')) {
                window.location.href = 'index.html';
            }
            return;
        }

        const data = await response.json();
        if (data.success && data.usuario) {
            const usr = data.usuario;
            localStorage.setItem('sgr_user', JSON.stringify(usr));
            aplicarDatosUsuarioEnHeader(usr);

            const esAdmin = usuarioPuedeGestionarTrimestres(usr);
            const paginasProhibidas = ['usuarios.html', 'roles.html', 'delegaciones.html', 'items.html'];

            if (!esAdmin && paginasProhibidas.some(p => paginaActual.includes(p))) {
                window.location.href = 'organizaciones.html';
            }
        }
    } catch (error) {
        console.error('❌ Error al sincronizar sesión:', error);
    }
}

async function cerrarSesion() {
    const API = window.location.protocol.startsWith('http')
        ? `${window.location.origin}/api`
        : 'http://localhost:3000/api';

    try {
        await fetch(`${API}/logout`, { method: 'POST', credentials: 'include' });
    } catch (e) {}
    localStorage.removeItem('sgr_user');
    sessionStorage.clear();
    window.location.href = 'index.html';
}

// --- 2. GESTIÓN GLOBAL DE TRIMESTRES EN NAVBAR ---
async function inicializarTrimestresNavbar() {
    if (cacheTrimestresGlobal) {
        pintarOpcionesTrimestre(cacheTrimestresGlobal);
    }
    try {
        const res = await fetch('/api/trimestres');
        const data = await res.json();
        if (data.success) {
            cacheTrimestresGlobal = data;
            sessionStorage.setItem('sgr_trimestres_cache', JSON.stringify(data));
            pintarOpcionesTrimestre(data);
        }
    } catch (e) {
        console.error('Error cargando trimestres en navbar:', e);
    }
}

async function cambiarTrimestreGlobal(idTrimestre) {
    if (!idTrimestre) return;
    sessionStorage.removeItem('sgr_trimestres_cache');
    const res = await fetch('/api/trimestres/seleccionar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id_trimestre: idTrimestre })
    });
    const data = await res.json();
    if (data.success) {
        window.location.reload();
    }
}

function abrirModalTrimestres() {
    if (!usuarioPuedeGestionarTrimestres()) return;
    const modalEl = document.getElementById('modalConfigTrimestres');
    if (modalEl && window.bootstrap) {
        new bootstrap.Modal(modalEl).show();
    }
}

async function crearNuevoTrimestre(e) {
    e.preventDefault();
    if (!usuarioPuedeGestionarTrimestres()) {
        alert('No tienes permisos para crear trimestres.');
        return;
    }
    const payload = {
        nombre: document.getElementById('trimNombre').value,
        fecha_inicio: document.getElementById('trimInicio').value,
        fecha_fin: document.getElementById('trimFin').value,
        activar_inmediato: document.getElementById('trimActivar').checked
    };
    const res = await fetch('/api/trimestres', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (data.success) {
        sessionStorage.removeItem('sgr_trimestres_cache');
        alert(data.message);
        window.location.reload();
    } else {
        alert(data.message || 'Error al crear período');
    }
}

async function ejecutarTraspasoPendientes() {
    if (!usuarioPuedeGestionarTrimestres()) {
        alert('No tienes permisos para traspasar períodos.');
        return;
    }
    const origen = document.getElementById('trimOrigen').value;
    const destino = document.getElementById('trimDestino').value;
    if (!confirm('¿Confirmas cerrar el período origen y trasladar todas las gestiones pendientes al período destino?')) return;

    const res = await fetch('/api/trimestres/traspasar-pendientes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id_trimestre_origen: origen, id_trimestre_destino: destino })
    });
    const data = await res.json();
    if (data.success) {
        sessionStorage.removeItem('sgr_trimestres_cache');
        alert(data.message);
        window.location.reload();
    } else {
        alert(data.message || 'Error al traspasar pendientes');
    }
}