# Sistema de Gestión de Requerimientos (SGR) - Municipalidad de La Serena

Aplicación web para registrar, derivar y hacer seguimiento a las atenciones ciudadanas en las delegaciones territoriales de La Serena.

- Aplicación en producción (AWS): https://proyecto-sgr-cl.duckdns.org
- Repositorio: https://github.com/Alejandro33061/proyecto-sgr

## Integrantes
- Javier Enrique Pérez González
- Alejandro Andrés Cantillanes Ramiréz
- Joaquín Alonso Galleguillos Gallardo

## Tecnologías usadas
- Frontend: HTML, CSS, JavaScript, Bootstrap 5, SweetAlert2

- Backend: Node.js y Express

- Base de datos: MySQL (sgr_laserena)

- Infraestructura y Despliegue: AWS EC2 (Ubuntu), Nginx (Reverse Proxy + SSL/HTTPS con Certbot), PM2

## Funcionalidades principales
- Inicio de sesión con contraseñas encriptadas (bcrypt) y recuperación de contraseña por correo.

- Mantenedores (CRUD) de delegaciones, roles, usuarios, ítems/metas, tipos y sub-tipos de atención.

- Registro y seguimiento de atenciones ciudadanas (vista en tabla y tablero tipo tubo/kanban) con respaldo de imágenes.

- Gestión de cartas de compromiso, organizaciones comunitarias y dirigentes.

- Semáforo de cumplimiento por delegación y trimestre (cálculo de gestiones realizadas, reclamos y ausencias).

## Usuarios de demostración

|            Rol                |       Delegación / Sector       |   Usuario    |       Correo                 | Contraseña 

|   Administrador               |     Todas (Comunal)             |   admin      |   admin@laserena.cl          | admin1234 
|   Delegado*                   |     DEL-001 \| Sector Centro    |   alan.vk    |   alan.vk@laserena.cl        | delegado1234 
|   Gestor Social               |     Las Compañías               |   rfuentes   |   rodrigo12345@laserena.cl   | rodrigoeste12345 
|   Organizaciones Comunitarias |     Sector Centro               |   volivares  |   valentina12345@laserena.cl | valebelen12345

## Ejecución en local

Requisito obligatorio: Antes de ejecutar el proyecto en local, es necesario tener abierto XAMPP encendido. Si MySQL está apagado, el servidor arrojará un error de conexión al intentar arrancar.

Abre la carpeta del proyecto en Visual Studio Code y ejecuta en la terminal:

```bash
npm install
node server.js