import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const RELEASE_DIR = path.join(ROOT, 'release');
const STAGE_DIR = path.join(RELEASE_DIR, 'editalhoje-pronto-para-subir');
const ZIP_PATH = path.join(RELEASE_DIR, 'EditalHoje-producao.zip');

const ROOT_FILES = [
  'package.json',
  '.env.example',
  '.gitignore',
  '.dockerignore',
  'Dockerfile',
  'render.yaml',
  'Procfile',
  'README.md',
];

const PROD_DIRS = ['src', 'public', 'deploy', 'docs', 'scripts'];

function countFiles(dir) {
  let total = 0;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) total += countFiles(full);
    else total += 1;
  }
  return total;
}

fs.rmSync(STAGE_DIR, { recursive: true, force: true });
fs.rmSync(ZIP_PATH, { force: true });
fs.mkdirSync(STAGE_DIR, { recursive: true });

for (const rel of ROOT_FILES) {
  const src = path.join(ROOT, rel);
  if (fs.existsSync(src)) {
    fs.copyFileSync(src, path.join(STAGE_DIR, rel));
  }
}

for (const dir of PROD_DIRS) {
  const srcDir = path.join(ROOT, dir);
  if (fs.existsSync(srcDir)) {
    fs.cpSync(srcDir, path.join(STAGE_DIR, dir), { recursive: true });
  }
}

// Pasta data vazia pronta para o SQLite em produção
const dataDir = path.join(STAGE_DIR, 'data');
fs.mkdirSync(dataDir, { recursive: true });
fs.writeFileSync(path.join(dataDir, '.gitkeep'), '', 'utf8');

if (process.platform === 'win32') {
  execFileSync(
    'powershell',
    [
      '-NoProfile',
      '-Command',
      `Compress-Archive -Path '${path.join(STAGE_DIR, '*').replace(/'/g, "''")}' -DestinationPath '${ZIP_PATH.replace(/'/g, "''")}' -CompressionLevel Optimal`,
    ],
    { stdio: 'inherit' }
  );
} else {
  execFileSync('zip', ['-r', '-q', ZIP_PATH, '.'], { cwd: STAGE_DIR, stdio: 'inherit' });
}

const filesCount = countFiles(STAGE_DIR);
const zipKb = (fs.statSync(ZIP_PATH).size / 1024).toFixed(1);

console.log('\nPacote de produção gerado com sucesso!');
console.log(`  Pasta limpa : ${STAGE_DIR} (${filesCount} arquivos)`);
console.log(`  Arquivo ZIP : ${ZIP_PATH} (${zipKb} KB)\n`);
