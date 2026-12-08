# Sistema de Gestión de Requerimientos (SGR) - Municipalidad de La Serena

Aplicación web para registrar, derivar y hacer seguimiento a las atenciones ciudadanas en las delegaciones territoriales de La Serena.

Repositorio: https://github.com/Alejandro33061/proyecto-sgr

## Integrantes
- Javier Enrique Pérez González
- Alejandro Cantillanes
- Joaquín Alonso Galleguillos Gallardo

## Tecnologías usadas
- Frontend: HTML, CSS, JavaScript, Bootstrap 5, SweetAlert2
- Backend: Node.js y Express
- Base de datos: MySQL (sgr_laserena)

## Funcionalidades principales
- Inicio de sesión y recuperación de contraseña por correo.
- Mantenedores (CRUD) de delegaciones, roles, usuarios, ítems/metas, tipos y sub-tipos de atención.
- Registro y seguimiento de atenciones ciudadanas (vista en tabla y tablero tipo tubo/kanban) con respaldo de imágenes.
- Gestión de cartas de compromiso, organizaciones comunitarias y dirigentes.
- Semáforo de cumplimiento por delegación y trimestre (cálculo de gestiones realizadas, reclamos y ausencias).

## Ejecución en local

**Requisito obligatorio**: Antes de ejecutar el proyecto, es 100% necesario 
tener abierto XAMPP con el servicio de MySQL encendido (y Apache si vas a revisar phpMyAdmin).
Si MySQL está apagado, el servidor arrojará un error de conexión al intentar arrancar.

Abre la carpeta del proyecto en Visual Studio Code y ejecuta en la terminal:

```bash
npm install
node server.js
```

Al ejecutar node server.js con MySQL activo, se crea la base de datos y las tablas si no existen. 
Luego basta con abrir http://localhost:3000 en el navegador.

## Credencial de prueba (entorno local)
Rol: Delegado Territorial (Sector Centro)

Correo: alan.vk@laserena.cl

Contraseña: Delegado1234