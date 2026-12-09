import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

const envFile = path.join(ROOT, '.env');
if (fs.existsSync(envFile) && typeof process.loadEnvFile === 'function') {
  process.loadEnvFile(envFile);
}

const dbPath = process.env.DB_PATH || path.join(ROOT, 'data', 'editalhoje.db');
const backupDir = path.join(path.dirname(dbPath), 'backups');
const keepDays = Math.max(1, Number(process.env.BACKUP_KEEP_DAYS || 7));

if (!fs.existsSync(dbPath)) {
  console.error(`Banco não encontrado em: ${dbPath}`);
  process.exit(1);
}

fs.mkdirSync(backupDir, { recursive: true });
const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
const outPath = path.join(backupDir, `editalhoje-${stamp}.db`);

// VACUUM INTO gera snapshot consistente mesmo com o site rodando (WAL ativo)
const db = new DatabaseSync(dbPath);
try {
  db.exec(`VACUUM INTO '${outPath.replace(/'/g, "''")}'`);
} finally {
  db.close();
}

// Rotação automática de backups antigos
const cutoffMs = Date.now() - keepDays * 24 * 60 * 60 * 1000;
let removed = 0;
for (const name of fs.readdirSync(backupDir)) {
  if (!name.startsWith('editalhoje-') || !name.endsWith('.db')) continue;
  const full = path.join(backupDir, name);
  if (fs.statSync(full).mtimeMs < cutoffMs) {
    fs.unlinkSync(full);
    removed += 1;
  }
}

const kb = (fs.statSync(outPath).size / 1024).toFixed(1);
console.log(`Backup seguro criado: ${outPath} (${kb} KB) · Antigos removidos: ${removed}`);
