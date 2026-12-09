import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export function openDatabase(dbPath) {
  if (dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }

  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA foreign_keys = ON;');
  if (dbPath !== ':memory:') {
    db.exec('PRAGMA journal_mode = WAL;');
    db.exec('PRAGMA synchronous = NORMAL;');
  }

  db.exec(`
    CREATE TABLE IF NOT EXISTS admins (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT NOT NULL UNIQUE COLLATE NOCASE,
      password_hash TEXT NOT NULL,
      full_name TEXT NOT NULL DEFAULT 'Editor Edital Hoje',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS sessions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      admin_id INTEGER NOT NULL REFERENCES admins(id) ON DELETE CASCADE,
      token_hash TEXT NOT NULL UNIQUE,
      csrf_token TEXT NOT NULL,
      ip_address TEXT NOT NULL DEFAULT '',
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS articles (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      slug TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      organ TEXT NOT NULL DEFAULT '',
      state_code TEXT NOT NULL DEFAULT 'NAC',
      city TEXT NOT NULL DEFAULT '',
      sphere TEXT NOT NULL DEFAULT 'Estadual',
      status TEXT NOT NULL DEFAULT 'aberto'
        CHECK (status IN ('aberto', 'previsto', 'banca_definida', 'encerrado')),
      area TEXT NOT NULL DEFAULT 'administrativa',
      education_level TEXT NOT NULL DEFAULT 'Todos os Níveis',
      vacancies_count INTEGER NOT NULL DEFAULT 0,
      salary_min INTEGER,
      salary_max INTEGER,
      salary_text TEXT NOT NULL DEFAULT 'A definir no edital',
      board TEXT NOT NULL DEFAULT 'A definir',
      registration_fee TEXT NOT NULL DEFAULT '',
      registration_deadline TEXT NOT NULL DEFAULT '',
      exam_date TEXT NOT NULL DEFAULT '',
      official_site_url TEXT NOT NULL DEFAULT '',
      edital_url TEXT NOT NULL DEFAULT '',
      image_url TEXT NOT NULL DEFAULT '',
      base_subjects_json TEXT NOT NULL DEFAULT '[]',
      cycle_tag TEXT NOT NULL DEFAULT 'aberto_recente'
        CHECK (cycle_tag IN ('aberto_recente', 'dezembro_2026', 'previsto_2027')),
      source_name TEXT NOT NULL DEFAULT 'Redação Edital Hoje',
      source_url TEXT NOT NULL DEFAULT '',
      source_fingerprint TEXT UNIQUE,
      excerpt TEXT NOT NULL DEFAULT '',
      content_md TEXT NOT NULL,
      faq_json TEXT NOT NULL DEFAULT '[]',
      publish_status TEXT NOT NULL DEFAULT 'published'
        CHECK (publish_status IN ('published', 'draft')),
      ai_generated INTEGER NOT NULL DEFAULT 0,
      ai_provider TEXT NOT NULL DEFAULT 'editorial',
      views_count INTEGER NOT NULL DEFAULT 0,
      published_at TEXT NOT NULL DEFAULT (datetime('now')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS sources (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      url TEXT NOT NULL UNIQUE,
      category TEXT NOT NULL DEFAULT 'abertos',
      enabled INTEGER NOT NULL DEFAULT 1,
      last_checked_at TEXT,
      last_status TEXT NOT NULL DEFAULT 'Aguardando',
      items_found INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS scout_runs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      trigger_type TEXT NOT NULL DEFAULT 'manual',
      feeds_checked INTEGER NOT NULL DEFAULT 0,
      items_scanned INTEGER NOT NULL DEFAULT 0,
      articles_created INTEGER NOT NULL DEFAULT 0,
      duplicates_skipped INTEGER NOT NULL DEFAULT 0,
      ai_provider TEXT NOT NULL DEFAULT 'sintetizador-local',
      status TEXT NOT NULL DEFAULT 'ok',
      summary TEXT NOT NULL DEFAULT '',
      duration_ms INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS alert_subscribers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT NOT NULL UNIQUE COLLATE NOCASE,
      state_code TEXT NOT NULL DEFAULT '',
      area TEXT NOT NULL DEFAULT '',
      education_level TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS contact_messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT NOT NULL,
      subject TEXT NOT NULL,
      message TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_articles_pub_state ON articles (publish_status, state_code, status, published_at DESC);
    CREATE INDEX IF NOT EXISTS idx_articles_area ON articles (publish_status, area, published_at DESC);
    CREATE INDEX IF NOT EXISTS idx_articles_salary ON articles (publish_status, salary_max DESC);
    CREATE INDEX IF NOT EXISTS idx_sessions_expires ON sessions (expires_at);
  `);

  const ensureColumn = (table, col, def) => {
    const cols = db.prepare(`PRAGMA table_info(${table})`).all();
    if (!cols.some((c) => c.name === col)) {
      db.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${def};`);
    }
  };
  ensureColumn('articles', 'official_site_url', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('articles', 'image_url', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('articles', 'base_subjects_json', "TEXT NOT NULL DEFAULT '[]'");
  ensureColumn('articles', 'cycle_tag', "TEXT NOT NULL DEFAULT 'aberto_recente'");

  return db;
}

export function getSettingsMap(db) {
  const rows = db.prepare('SELECT key, value FROM settings').all();
  const map = {};
  for (const r of rows) map[r.key] = r.value;
  return map;
}

export function setSetting(db, key, value) {
  db.prepare(
    'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
  ).run(key, String(value ?? ''));
}
