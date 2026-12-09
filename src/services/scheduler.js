import { getSettingsMap } from '../db/database.js';
import { runAiScout } from './ai-scout.js';

function getBrasiliaParts(date = new Date()) {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  const parts = Object.fromEntries(formatter.formatToParts(date).map((p) => [p.type, p.value]));
  return {
    dateKey: `${parts.year}-${parts.month}-${parts.day}`,
    hour: Number(parts.hour),
    minute: Number(parts.minute),
  };
}

function parseHoursList(raw) {
  const nums = String(raw || '8,13,19')
    .split(/[,;\s]+/)
    .map((v) => Number.parseInt(v, 10))
    .filter((n) => Number.isInteger(n) && n >= 0 && n <= 23);
  const unique = [...new Set(nums)].sort((a, b) => a - b);
  return unique.length ? unique : [8, 13, 19];
}

/**
 * Agendador nativo 3x/dia no horário de Brasília (padrão: 08:00, 13:00 e 19:00).
 */
export function createScoutScheduler(db) {
  let running = false;
  let lastSlotKey = '';
  let timer = null;

  async function tick() {
    if (running) return;
    const settings = getSettingsMap(db);
    if (settings.scout_enabled === 'false') return;

    const hours = parseHoursList(settings.scout_hours_brt);
    const nowBrt = getBrasiliaParts();
    const slotKey = `${nowBrt.dateKey}-${String(nowBrt.hour).padStart(2, '0')}`;

    if (hours.includes(nowBrt.hour) && nowBrt.minute < 10 && lastSlotKey !== slotKey) {
      lastSlotKey = slotKey;
      running = true;
      try {
        const res = await runAiScout(db, { triggerType: 'automatico-3x' });
        console.log(`[Edital Hoje IA 3x/dia] ${res.summary}`);
      } catch (err) {
        console.error('[Edital Hoje IA 3x/dia] Erro:', err.message);
      } finally {
        running = false;
      }
    }
  }

  function start() {
    if (timer) return;
    timer = setInterval(tick, 60 * 1000);
    if (timer.unref) timer.unref();
  }

  function stop() {
    if (timer) {
      clearInterval(timer);
      timer = null;
    }
  }

  function getStatus() {
    const settings = getSettingsMap(db);
    const hours = parseHoursList(settings.scout_hours_brt);
    const nowBrt = getBrasiliaParts();
    const nextHourToday = hours.find((h) => h > nowBrt.hour);
    const nextRunLabel =
      nextHourToday !== undefined
        ? `Hoje às ${String(nextHourToday).padStart(2, '0')}:00 (Brasília)`
        : `Amanhã às ${String(hours[0]).padStart(2, '0')}:00 (Brasília)`;

    return {
      enabled: settings.scout_enabled !== 'false',
      running,
      hoursBrt: hours,
      scheduleText: hours.map((h) => `${String(h).padStart(2, '0')}:00`).join(' · ') + ' (Horário de Brasília)',
      nextRunLabel,
    };
  }

  async function runNow(maxNew = null) {
    if (running) {
      throw Object.assign(new Error('Uma pesquisa automática já está em andamento. Aguarde alguns segundos.'), {
        statusCode: 409,
      });
    }
    running = true;
    try {
      return await runAiScout(db, { triggerType: 'manual', maxNew });
    } finally {
      running = false;
    }
  }

  return { start, stop, getStatus, runNow };
}
