// Lee el token de OpenCode desde su base de datos local, lo refresca si hace
// falta (guardando el token rotado de vuelta para no invalidar la sesión de
// OpenCode) y consulta el consumo de OpenCode Go.

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const DB_PATH = path.join(os.homedir(), '.local', 'share', 'opencode', 'opencode.db');
const USAGE_URL = 'https://opencode.ai/inference/go/v1/usage';
const TOKEN_URL = 'https://opencode.ai/console/auth/device/token';
const CLIENT_ID = 'opencode-cli';
const USER_AGENT = 'opencode-usage-widget/1.0';

let refreshing = null;
let lastGood = null;

function openDb() {
  if (!fs.existsSync(DB_PATH)) {
    throw new Error('No se encontró OpenCode en este usuario. Instálalo e inicia sesión con /connect.');
  }
  return new DatabaseSync(DB_PATH);
}

function readCredential() {
  const db = openDb();
  try {
    const row = db
      .prepare("SELECT id, value FROM credential WHERE integration_id = 'opencode' ORDER BY time_updated DESC LIMIT 1")
      .get();
    if (!row) throw new Error('No hay sesión de OpenCode guardada. Ejecuta /connect en OpenCode.');
    let data;
    try {
      data = JSON.parse(row.value);
    } catch {
      throw new Error('La sesión de OpenCode está dañada. Vuelve a iniciar sesión con /connect.');
    }
    if (!data || typeof data.access !== 'string') {
      throw new Error('La sesión de OpenCode no es válida. Vuelve a iniciar sesión con /connect.');
    }
    return { id: row.id, data };
  } finally {
    db.close();
  }
}

function writeCredential(id, data) {
  const db = openDb();
  try {
    db.exec('PRAGMA busy_timeout = 5000');
    db.prepare('UPDATE credential SET value = ?, time_updated = ? WHERE id = ?').run(
      JSON.stringify(data),
      Date.now(),
      id,
    );
  } finally {
    db.close();
  }
}

async function refreshCredential(force) {
  if (refreshing) return refreshing;
  refreshing = (async () => {
    const { id, data } = readCredential();
    if (!data.refresh) throw new Error('La sesión de OpenCode no tiene refresh token. Vuelve a conectar con /connect.');
    if (!force && typeof data.expires === 'number' && data.expires - Date.now() > 60_000) {
      return data.access;
    }

    const res = await fetch(TOKEN_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': USER_AGENT,
      },
      body: JSON.stringify({
        grant_type: 'refresh_token',
        refresh_token: data.refresh,
        client_id: CLIENT_ID,
      }),
    });

    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      if (res.status === 400 && body.error === 'invalid_grant') {
        throw new Error('La sesión de OpenCode expiró. Vuelve a iniciar sesión con /connect en OpenCode.');
      }
      throw new Error(`No se pudo refrescar la sesión (HTTP ${res.status}).`);
    }

    const next = {
      ...data,
      access: body.access_token,
      refresh: body.refresh_token || data.refresh,
      expires: Date.now() + (body.expires_in || 0) * 1000,
    };
    if (body.org_id && next.metadata) {
      next.metadata = {
        ...next.metadata,
        orgID: body.org_id,
        orgName: next.metadata.orgID === body.org_id ? next.metadata.orgName : body.org_id,
      };
    }
    writeCredential(id, next);
    return next.access;
  })();
  try {
    return await refreshing;
  } finally {
    refreshing = null;
  }
}

async function callUsage(access) {
  const res = await fetch(USAGE_URL, {
    headers: { Authorization: `Bearer ${access}`, 'User-Agent': USER_AGENT },
  });
  const body = await res.json().catch(() => null);
  return { res, body };
}

function cleanMeter(meter) {
  if (!meter || typeof meter !== 'object') return {};
  return {
    status: typeof meter.status === 'string' ? meter.status : 'ok',
    percent: Number.isFinite(Number(meter.percent)) ? Number(meter.percent) : 0,
    resetsAt: typeof meter.resetsAt === 'string' ? meter.resetsAt : null,
  };
}

async function getUsage() {
  try {
    const { data } = readCredential();
    let access = data.access;
    if (typeof data.expires === 'number' && data.expires - Date.now() < 60_000) {
      access = await refreshCredential(true);
    }

    let { res, body } = await callUsage(access);
    if (res.status === 401) {
      access = await refreshCredential(true);
      ({ res, body } = await callUsage(access));
    }
    if (!res.ok || !body || !body.usage) {
      const message = body?.error?.message || `HTTP ${res.status}`;
      throw new Error(`OpenCode respondió: ${message}`);
    }

    // Solo se devuelve el consumo; nunca datos de la cuenta ni tokens.
    const result = {
      ok: true,
      usage: {
        rolling: cleanMeter(body.usage.rolling),
        weekly: cleanMeter(body.usage.weekly),
        monthly: cleanMeter(body.usage.monthly),
      },
      updatedAt: Date.now(),
    };
    lastGood = result;
    return result;
  } catch (err) {
    if (lastGood) {
      return {
        ...lastGood,
        ok: false,
        stale: true,
        error: err.message || String(err),
        checkedAt: Date.now(),
      };
    }
    return { ok: false, error: err.message || String(err), checkedAt: Date.now() };
  }
}

module.exports = { getUsage };
