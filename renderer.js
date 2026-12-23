/* global widget */

const REFRESH_MS = 30_000;
const RING_CIRCUMFERENCE = 2 * Math.PI * 43;

const STAGE_SIZES = {
  horizontal: { w: 302, h: 142 },
  vertical: { w: 194, h: 398 },
};

const METERS = [
  { key: 'rolling', el: 'm-rolling', longKey: 'longRolling' },
  { key: 'weekly', el: 'm-weekly', longKey: 'longWeekly' },
  { key: 'monthly', el: 'm-monthly', longKey: 'longMonthly' },
];

const FALLBACK = {
  resetNow: 'ya reinició',
  staleNote: 'Sin conexión: último dato guardado',
  warnExhausted: 'Cupo agotado: espera el reinicio o usa modelos gratis.',
  warn90: 'Te estás pasando: baja a DeepSeek Flash o espera el reinicio.',
  warn80: 'Ojo, te andas pasando: frena los modelos caros.',
  warn60: 'Vas consumiendo rápido.',
  loading: 'OpenCode Go: cargando…',
  longRolling: 'Cupo de 5 horas',
  longWeekly: 'Cupo semanal',
  longMonthly: 'Cupo mensual',
  units: { d: 'd', h: 'h', m: 'm', s: 's' },
};

const $ = (id) => document.getElementById(id);

let state = {
  data: null,
  fetching: false,
  layout: 'horizontal',
  locked: false,
  lang: 'es',
  t: FALLBACK,
  dateLocale: 'es-VE',
};

function tr(key) {
  return (state.t && state.t[key]) || FALLBACK[key] || '';
}

function colorFor(percent, status) {
  if (status && status !== 'ok') return 'var(--red)';
  if (percent >= 90) return 'var(--red)';
  if (percent >= 80) return 'var(--orange)';
  if (percent >= 60) return 'var(--amber)';
  return 'var(--green)';
}

function warningText(percent, status) {
  if (status && status !== 'ok') return tr('warnExhausted');
  if (percent >= 90) return tr('warn90');
  if (percent >= 80) return tr('warn80');
  if (percent >= 60) return tr('warn60');
  return '';
}

function formatCountdown(ms) {
  if (ms <= 0) return tr('resetNow');
  const u = (state.t && state.t.units) || FALLBACK.units;
  const totalSec = Math.floor(ms / 1000);
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (days > 0) return `${days}${u.d} ${hours}${u.h} ${mins}${u.m}`;
  if (hours > 0) return `${hours}${u.h} ${mins}${u.m} ${secs}${u.s}`;
  return `${mins}${u.m} ${secs}${u.s}`;
}

function resetText(iso, key, now) {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const diff = date.getTime() - now;
  if (key === 'rolling') {
    return `↻ ${formatCountdown(diff)}`;
  }
  if (key === 'weekly' || key === 'monthly') {
    if (diff > 0 && diff < 36 * 3600 * 1000) return `↻ ${formatCountdown(diff)}`;
    if (diff <= 0) return `↻ ${tr('resetNow')}`;
    const opts = { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false };
    return `↻ ${new Intl.DateTimeFormat(state.dateLocale, opts).format(date).replace(',', '')}`;
  }
  return `↻ ${formatCountdown(diff)}`;
}

function applyI18n(payload) {
  if (!payload || !payload.strings) return;
  state.lang = payload.lang || 'es';
  state.t = payload.strings;
  state.dateLocale = payload.dateLocale || payload.strings.dateLocale || 'es-VE';
  document.documentElement.lang = state.lang;

  for (const el of document.querySelectorAll('[data-i18n]')) {
    const key = el.dataset.i18n;
    if (state.t[key]) el.textContent = state.t[key];
  }
  const prefix = $('titlePrefix');
  if (prefix && state.t.titlePrefix) prefix.textContent = state.t.titlePrefix;

  if (state.data) render(state.data);
  else {
    for (const m of METERS) {
      const root = $(m.el);
      root.title = tr('loading');
    }
    updateCountdowns();
  }
}

function applyLayout(layout) {
  state.layout = layout === 'vertical' ? 'vertical' : 'horizontal';
  document.body.classList.toggle('layout-vertical', state.layout === 'vertical');
  const size = STAGE_SIZES[state.layout];
  const stage = $('stage');
  stage.style.width = `${size.w}px`;
  stage.style.height = `${size.h}px`;
  fitStage();
}

function fitStage() {
  const size = STAGE_SIZES[state.layout];
  const scale = Math.min(window.innerWidth / size.w, window.innerHeight / size.h);
  $('stage').style.transform = `translate(-50%, -50%) scale(${Math.max(0.1, scale)})`;
}

function render(data) {
  state.data = data;
  if (!data || !data.usage) {
    for (const m of METERS) {
      const root = $(m.el);
      root.querySelector('.pct').textContent = '—';
      root.title = data?.error ? `OpenCode Go: ${data.error}` : tr('loading');
    }
    return;
  }

  const now = Date.now();
  for (const m of METERS) {
    const u = data.usage[m.key] || {};
    const root = $(m.el);
    const percent = Math.max(0, Math.min(100, Number(u.percent) || 0));
    const status = u.status || 'ok';
    const color = colorFor(percent, status);
    const alert = (status && status !== 'ok') || percent >= 80;
    const warn = warningText(percent, status);

    root.style.setProperty('--accent', color);
    root.classList.toggle('alert', !!alert);
    root.querySelector('.pct').textContent = String(percent);
    root.querySelector('.ring-fill').style.strokeDashoffset = String(
      RING_CIRCUMFERENCE * (1 - percent / 100),
    );
    root.querySelector('[data-reset]').textContent = resetText(u.resetsAt, m.key, now) || '—';

    root.title = [
      `${tr(m.longKey)}: ${percent}%`,
      warn ? `⚠ ${warn}` : '',
      data.stale || data.ok === false ? tr('staleNote') : '',
    ]
      .filter(Boolean)
      .join(' · ');
  }
  updateCountdowns();
}

function updateCountdowns() {
  const data = state.data;
  if (!data || !data.usage) return;
  const now = Date.now();
  for (const m of METERS) {
    const u = data.usage[m.key] || {};
    const root = $(m.el);
    const text = resetText(u.resetsAt, m.key, now) || '—';
    const el = root.querySelector('[data-reset]');
    if (el.textContent !== text) el.textContent = text;
  }
}

async function fetchUsage() {
  if (state.fetching) return;
  state.fetching = true;
  try {
    const data = await widget.getUsage();
    render(data);
  } catch (err) {
    render({ ok: false, error: err?.message || String(err) });
  } finally {
    state.fetching = false;
  }
}

function setupResize() {
  for (const handle of document.querySelectorAll('.resize-handle')) {
    const corner = handle.dataset.corner;

    handle.addEventListener('pointerdown', async (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();
      handle.setPointerCapture(e.pointerId);
      const start = await widget.getBounds();
      const px = e.screenX;
      const py = e.screenY;
      let last = start;

      const onMove = (ev) => {
        const dx = ev.screenX - px;
        const dy = ev.screenY - py;
        // Estirar mantiene la proporción del contenido: así nunca queda espacio vacío.
        const growW = corner.includes('e') ? dx : -dx;
        const growH = corner.includes('s') ? dy : -dy;
        const fw = (start.width + growW) / start.width;
        const fh = (start.height + growH) / start.height;
        const byWidth =
          Math.abs(growW) / start.width >= Math.abs(growH) / start.height;
        let factor = byWidth ? fw : fh;
        factor = Math.max(factor, 140 / start.width, 90 / start.height, 0.1);
        const width = Math.round(start.width * factor);
        const height = Math.round(start.height * factor);
        const b = { width, height, x: start.x, y: start.y };
        if (corner.includes('w')) b.x = start.x + start.width - width;
        if (corner.includes('n')) b.y = start.y + start.height - height;
        last = b;
        widget.setBounds(b, 'resize');
      };

      const onUp = () => {
        handle.removeEventListener('pointermove', onMove);
        handle.removeEventListener('pointerup', onUp);
        handle.removeEventListener('pointercancel', onUp);
        try {
          handle.releasePointerCapture(e.pointerId);
        } catch {
          /* ignorar */
        }
        widget.saveBounds(last);
      };

      handle.addEventListener('pointermove', onMove);
      handle.addEventListener('pointerup', onUp);
      handle.addEventListener('pointercancel', onUp);
    });
  }
}

function setupDragAndHandles() {
  // Arrastrar mueve el widget; un clic sin arrastrar muestra/oculta las puntitas.
  document.body.addEventListener('pointerdown', async (e) => {
    if (e.button !== 0) return;
    if (e.target.closest('.resize-handle')) return;
    e.preventDefault();
    document.body.setPointerCapture(e.pointerId);
    const px = e.screenX;
    const py = e.screenY;
    const start = await widget.getBounds();
    if (!start) return;
    let moved = false;
    let last = start;

    const onMove = (ev) => {
      const dx = ev.screenX - px;
      const dy = ev.screenY - py;
      if (!moved && Math.hypot(dx, dy) > 3) moved = true;
      if (!moved || state.locked) return;
      last = { ...start, x: start.x + dx, y: start.y + dy };
      widget.setBounds(last, 'drag');
    };

    const onUp = () => {
      document.body.removeEventListener('pointermove', onMove);
      document.body.removeEventListener('pointerup', onUp);
      document.body.removeEventListener('pointercancel', onUp);
      try {
        document.body.releasePointerCapture(e.pointerId);
      } catch {
        /* ignorar */
      }
      if (moved) {
        if (!state.locked) widget.saveBounds(last);
      } else {
        document.body.classList.toggle('handles-on');
      }
    };

    document.body.addEventListener('pointermove', onMove);
    document.body.addEventListener('pointerup', onUp);
    document.body.addEventListener('pointercancel', onUp);
  });
}

function init() {
  fitStage();
  window.addEventListener('resize', fitStage);

  widget.onRefresh(() => fetchUsage());
  widget.onLockChanged((locked) => {
    state.locked = !!locked;
    document.body.classList.toggle('locked', state.locked);
  });
  widget.onLayoutChanged((layout) => applyLayout(layout));
  widget.onLangChanged(() => {
    widget.getI18n().then(applyI18n);
  });

  window.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    widget.showMenu();
  });

  setupResize();
  setupDragAndHandles();

  widget.isLocked().then((locked) => {
    state.locked = !!locked;
    document.body.classList.toggle('locked', state.locked);
  });
  widget.getLayout().then((layout) => applyLayout(layout));
  widget.getI18n().then(applyI18n);

  fetchUsage();
  setInterval(fetchUsage, REFRESH_MS);
  setInterval(updateCountdowns, 1000);
}

init();
