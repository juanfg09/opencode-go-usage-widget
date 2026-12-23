# Consumo de OpenCode Go — Widget

Widget de escritorio minimalista para Windows que muestra en **tres círculos** tu
consumo de la suscripción **OpenCode Go**: cupo de 5 horas, semanal y mensual, con
el contador de reinicio de cada límite.

> Proyecto NO oficial y no afiliado a OpenCode. Usa la sesión y la API públicas de
> OpenCode desde tu propio equipo; no incluye ni pide API keys.

## Características

- Tres aros con porcentaje de consumo y cuenta regresiva en vivo por cada límite.
- Se actualiza solo cada 30 segundos.
- Colores de alerta: agua/verde (normal), ámbar (≥ 60 %), naranja (≥ 80 %, "te andas
  pasando"), rojo (≥ 90 % o cupo agotado) con insignia y pulso.
- Vive **sobre el fondo de pantalla**: cualquier ventana normal lo tapa.
- **Multi-monitor**: aparece en todos los monitores con la misma posición relativa y
  el mismo tamaño (extendido o duplicado).
- Arrastrable; un clic muestra las puntitas de las esquinas para estirar manteniendo
  la proporción; clic derecho abre el menú.
- Diseño horizontal (en fila) o vertical (en columna).
- **Varios idiomas**: Español, English, Português y Français (menú *Idioma*).
- Inicio automático con Windows (se puede desactivar desde el menú).
- Bloqueo de posición para no moverlo sin querer.

## Instalación

1. Descarga el instalador desde [Releases](../../releases/latest).
2. Ejecuta `OpenCode-Go-Widget-Setup-x.y.z.exe`. Se instala en tu usuario (no pide
   administrador), crea accesos en Escritorio e Inicio y arranca solo.
3. Si Windows SmartScreen avisa que no hay firma, pulsa **Más información → Ejecutar
   de todas formas**. El código es abierto y puedes compilarlo tú mismo.
4. Debe estar OpenCode instalado y con sesión iniciada (`/connect`) en el mismo
   usuario de Windows.

Para verificar la descarga, compara el SHA-256 con el archivo `SHA256SUMS.txt` del
mismo Release:

```powershell
Get-FileHash .\OpenCode-Go-Widget-Setup-1.1.0.exe -Algorithm SHA256
```

## Uso

- **Arrastrar**: mantener pulsado el botón izquierdo y mover el widget.
- **Cambiar tamaño**: un clic (sin arrastrar) muestra 4 puntitas en las esquinas;
  arrastra una esquina para escalar. Otro clic las oculta.
- **Menú (clic derecho)**: Actualizar ahora · Abrir consola de OpenCode · Círculos en
  fila/columna · Bloquear posición · Iniciar con Windows · Tamaño por defecto ·
  Idioma · Cerrar widget.
- **Desinstalar**: Configuración → Aplicaciones → *OpenCode Go Widget*.

## Privacidad y seguridad

Resumen (detalle en [SECURITY.md](SECURITY.md)):

- Lee tu sesión local de OpenCode desde `%USERPROFILE%\.local\share\opencode\opencode.db`
  (integración `opencode`) y la usa **solo** contra `https://opencode.ai`:
  - `GET /inference/go/v1/usage` para leer el consumo.
  - `POST /console/auth/device/token` únicamente si el token venció, para renovarlo y
    guardar el token rotado en la misma base de datos de OpenCode.
- No envía datos a ningún otro servidor. Sin telemetría, analítica ni anuncios.
- No guarda tokens ni correo en archivos propios: solo posición, tamaño, diseño,
  idioma y opciones en `%APPDATA%\OpenCode Go Widget\window.json`.
- Aislamiento de Electron (`contextIsolation`, `sandbox`, sin Node en la interfaz),
  CSP restrictiva, navegación y ventanas nuevas bloqueadas, permisos denegados.
- No incluye ni pide API keys (Groq, OpenAI, DeepSeek, etc.).

## Compilar desde el código

Requisitos: Windows 10/11 x64, Node.js 22 o superior.

```powershell
npm ci
npm start        # ejecutar en desarrollo
npm run dist     # genera dist/OpenCode-Go-Widget-Setup-<version>.exe
```

También puedes usar el workflow de GitHub Actions (`.github/workflows/build.yml`)
que compila el instalador en cada tag `v*` o manualmente desde *Actions*.

## Estructura

```
main.js       proceso principal: ventanas por monitor, menú, ajustes, inicio auto
preload.js    puente IPC seguro hacia la interfaz
renderer.js   interfaz: aros, contadores, arrastrar/estirar, traducciones
usage.js      lectura/renovación de la sesión local y consulta de consumo
locales.js    textos en español, inglés, portugués y francés
index.html / styles.css
build/        icono de la aplicación
```

## Licencia

[MIT](LICENSE) © 2026 juanfg09-Dev
