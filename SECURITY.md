# Seguridad y privacidad

## Qué datos toca el widget

- **Credencial local de OpenCode** (`%USERPROFILE%\.local\share\opencode\opencode.db`,
  tabla `credential`, integración `opencode`): lee `access`, `refresh` y `expires`
  para consultar el consumo. Si el token está vencido, lo renueva contra
  `https://opencode.ai/console/auth/device/token` y guarda el token rotado en la
  misma base de datos de OpenCode para no cerrar tu sesión.
- **Consumo**: consulta `https://opencode.ai/inference/go/v1/usage` y solo muestra
  los porcentajes y fechas de reinicio de los tres límites.
- **Preferencias**: guarda en `%APPDATA%\OpenCode Go Widget\window.json` posición,
  tamaño, diseño, idioma y opciones (no guarda tokens, correo ni credenciales).

## Qué NO hace

- No envía información a ningún servidor distinto de `opencode.ai`.
- No tiene telemetría, analítica, publicidad, auto-actualizador ni código remoto.
- No registra tokens ni datos de cuenta en logs, archivos propios ni pantalla.
- No ejecuta comandos del sistema ni abre URLs que no sean la consola oficial.

## Medidas de seguridad

- Proceso de renderizado aislado (`contextIsolation`, `sandbox`, sin integración de Node).
- Solo se exponen por IPC las operaciones necesarias (leer consumo, mover/redimensionar,
  menú, idioma).
- Política CSP restrictiva (`default-src 'none'`), navegación y ventanas nuevas bloqueadas,
  permisos del navegador denegados, DevTools deshabilitado en la versión instalada.
- Consultas SQL parametrizadas y datos de la API saneados antes de llegar a la interfaz.

## Reportar vulnerabilidades

Abre un *issue* privado o un aviso de seguridad en
<https://github.com/juanfg09/opencode-go-usage-widget/security/advisories/new>.
No publiques tokens ni datos personales en los issues.
