#!/usr/bin/env node
/**
 * Lightweight zero-dependency site integrity check for Visualizing Visuals.
 * Verifies:
 *  1. Every CSS var(--...) used without a fallback in src/ is defined somewhere in src/.
 *  2. Every /assets/... path referenced in src/ exists in public/.
 *  3. Every icon in public/assets/icons/ is referenced in src/.
 *  4. Every href in src/data/projects.ts resolves to a real Astro page in src/pages/.
 */

import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const SRC_DIR = path.join(ROOT, 'src');
const PUBLIC_DIR = path.join(ROOT, 'public');

function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === '.DS_Store') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else out.push(full);
  }
  return out;
}

const srcFiles = walk(SRC_DIR);
const errors = [];

// 1. CSS custom properties check
const definedVars = new Set();
const usedVars = [];

for (const file of srcFiles) {
  const ext = path.extname(file);
  if (!['.css', '.astro', '.ts'].includes(ext)) continue;
  const text = fs.readFileSync(file, 'utf8');

  for (const m of text.matchAll(/(--[a-zA-Z0-9_-]+)\s*:/g)) {
    definedVars.add(m[1]);
  }
  for (const m of text.matchAll(/setProperty\(\s*['"](--[a-zA-Z0-9_-]+)['"]/g)) {
    definedVars.add(m[1]);
  }

  if (ext === '.css' || ext === '.astro') {
    const lines = text.split('\n');
    lines.forEach((line, idx) => {
      for (const m of line.matchAll(/var\(\s*(--[a-zA-Z0-9_-]+)\s*([,)])/g)) {
        if (m[2] !== ',') {
          usedVars.push({
            file: path.relative(ROOT, file),
            line: idx + 1,
            name: m[1],
          });
        }
      }
    });
  }
}

for (const u of usedVars) {
  if (!definedVars.has(u.name)) {
    errors.push(`Undefined CSS token ${u.name} at ${u.file}:${u.line}`);
  }
}

// 2. /assets/... references exist in public/
const allSrcText = srcFiles
  .map((f) => ({ file: path.relative(ROOT, f), text: fs.readFileSync(f, 'utf8') }))
  .filter(Boolean);

for (const { file, text } of allSrcText) {
  for (const m of text.matchAll(/['"](\/assets\/[^'"#?]+)['"]/g)) {
    const assetRel = m[1].replace(/^\//, '');
    const fullPath = path.join(PUBLIC_DIR, assetRel);
    if (!fs.existsSync(fullPath)) {
      errors.push(`Missing public asset /${assetRel} referenced in ${file}`);
    }
  }
}

// 3. Unused icons in public/assets/icons/
const iconFiles = walk(path.join(PUBLIC_DIR, 'assets', 'icons'));
const combinedSrc = allSrcText.map((entry) => entry.text).join('\n');
for (const iconPath of iconFiles) {
  const relUrl = '/' + path.relative(PUBLIC_DIR, iconPath).split(path.sep).join('/');
  if (!combinedSrc.includes(relUrl)) {
    errors.push(`Unused icon asset ${relUrl}`);
  }
}

// 4. Every href in src/data/projects.ts maps to a page in src/pages/
const projectsText = fs.readFileSync(path.join(SRC_DIR, 'data', 'projects.ts'), 'utf8');
for (const m of projectsText.matchAll(/href:\s*['"]([^'"]+)['"]/g)) {
  const href = m[1];
  if (!href.startsWith('/')) continue;
  const clean = href.replace(/^\/+|\/+$/g, '');
  const indexPage = path.join(SRC_DIR, 'pages', clean, 'index.astro');
  const directPage = path.join(SRC_DIR, 'pages', `${clean}.astro`);
  if (!fs.existsSync(indexPage) && !fs.existsSync(directPage)) {
    errors.push(`Route ${href} in src/data/projects.ts has no matching page in src/pages/`);
  }
}

if (errors.length > 0) {
  console.error('Site check failed:');
  for (const err of errors) console.error(`  - ${err}`);
  process.exit(1);
}

console.log(
  `Site check passed (${srcFiles.length} source files, ${iconFiles.length} icons, 0 undefined CSS tokens, 0 broken routes/assets).`
);
