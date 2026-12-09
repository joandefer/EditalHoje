import path from 'node:path';
import { openDatabase } from '../db/database.js';
import { seedDatabaseIfEmpty } from '../db/seed.js';
import { runAiScout } from './ai-scout.js';

const dbPath = process.env.DB_PATH || path.resolve(process.cwd(), 'data', 'editalhoje.db');
const db = openDatabase(dbPath);
await seedDatabaseIfEmpty(db);
console.log('Iniciando pesquisa automática Edital Hoje...');
const result = await runAiScout(db, { triggerType: 'cli' });
console.log('Concluído:', result);
db.close();
