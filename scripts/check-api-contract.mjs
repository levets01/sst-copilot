#!/usr/bin/env node
/**
 * Verifica estáticamente que cada ruta llamada desde
 * apps/web/src/lib/api.ts exista como decorador HTTP en los controllers de
 * apps/api/src, comparando método y path (incluyendo :params).
 *
 * No requiere servidor ni dependencias externas.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const API_SRC = path.join(ROOT, 'apps', 'api', 'src');
const WEB_API = path.join(ROOT, 'apps', 'web', 'src', 'lib', 'api.ts');

function walk(dir, predicate) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(full, predicate));
    else if (predicate(full)) out.push(full);
  }
  return out;
}

function normalizeRoute(route) {
  const clean = `/${route.split('/').filter(Boolean).join('/')}`;
  return clean === '/' ? '/' : clean.replace(/\/+$/, '');
}

function collectBackendRoutes() {
  const files = walk(API_SRC, (f) => f.endsWith('.controller.ts'));
  const routes = new Map();

  for (const file of files) {
    const source = fs.readFileSync(file, 'utf8');
    const controllerMatch = /@Controller\(\s*(['"`])([^'"`]*)\1\s*\)/.exec(source);
    if (!controllerMatch) continue;
    const controllerPrefix = controllerMatch[2];

    const decoratorRegex =
      /@(Get|Post|Patch|Put|Delete)(?:\s*\(\s*(?:(['"`])([^'"`]*)\2)?\s*\))?/g;
    let match;
    while ((match = decoratorRegex.exec(source)) !== null) {
      const method = match[1].toUpperCase();
      const route = match[3] ?? '';
      const fullPath = normalizeRoute(`/api/${controllerPrefix}/${route}`);
      const key = `${method} ${fullPath}`;
      routes.set(key, path.relative(ROOT, file));
    }
  }

  return routes;
}

function findClosingParen(source, openIndex) {
  let depth = 0;
  let i = openIndex;
  while (i < source.length) {
    const ch = source[i];
    if (ch === "'" || ch === '"' || ch === '`') {
      const quote = ch;
      i += 1;
      while (i < source.length) {
        if (source[i] === '\\') {
          i += 2;
          continue;
        }
        if (source[i] === quote) {
          i += 1;
          break;
        }
        i += 1;
      }
      continue;
    }
    if (ch === '(') depth += 1;
    else if (ch === ')') {
      depth -= 1;
      if (depth === 0) return i;
    }
    i += 1;
  }
  return -1;
}

function normalizeClientPath(rawPath) {
  let output = '';
  let i = 0;
  while (i < rawPath.length) {
    if (rawPath[i] === '$' && rawPath[i + 1] === '{') {
      let depth = 1;
      let j = i + 2;
      while (j < rawPath.length && depth > 0) {
        if (rawPath[j] === '{') depth += 1;
        else if (rawPath[j] === '}') depth -= 1;
        j += 1;
      }
      const expr = rawPath.slice(i + 2, j - 1).trim();
      const isQueryHelper = /^(queryString|qs|query|params)\b/.test(expr);
      const isIdentifier = /^[A-Za-z_$][\w$]*$/.test(expr);
      if (!isQueryHelper) {
        output += isIdentifier ? `:${expr}` : ':param';
      }
      i = j;
      continue;
    }
    output += rawPath[i];
    i += 1;
  }

  const queryIndex = output.indexOf('?');
  if (queryIndex >= 0) output = output.slice(0, queryIndex);
  return normalizeRoute(output);
}

function collectClientRoutes() {
  const source = fs.readFileSync(WEB_API, 'utf8');
  const callRegex =
    /\b(requestBlobWithHeaders|requestBlob|request)\s*(?:<[^>]*?>)?\s*\(/g;
  const routes = [];
  let match;

  while ((match = callRegex.exec(source)) !== null) {
    const openIndex = source.indexOf('(', match.index + match[0].length - 1);
    const closeIndex = findClosingParen(source, openIndex);
    if (closeIndex < 0) continue;
    const argsText = source.slice(openIndex + 1, closeIndex);

    const pathMatch = /^\s*(['"`])(\/[\s\S]*?)\1\s*(?:,|$)/.exec(argsText);
    if (!pathMatch) continue;
    const rawPath = pathMatch[2];
    const methodMatch = /\bmethod:\s*(['"`])([A-Z]+)\1/.exec(argsText);
    const method = methodMatch ? methodMatch[2] : 'GET';
    const line = source.slice(0, match.index).split('\n').length;
    // API_BASE ya incluye el prefijo global /api del backend.
    const normalized = normalizeClientPath(rawPath);
    routes.push({
      method,
      path: normalizeRoute(`/api/${normalized}`),
      rawPath,
      line,
    });
  }

  return routes;
}

const backendRoutes = collectBackendRoutes();
const clientRoutes = collectClientRoutes();

const missing = [];
const matched = [];

for (const client of clientRoutes) {
  const key = `${client.method} ${client.path}`;
  if (backendRoutes.has(key)) {
    matched.push(key);
  } else {
    missing.push(client);
  }
}

const clientKeys = new Set(clientRoutes.map((r) => `${r.method} ${r.path}`));
const uncovered = [...backendRoutes.keys()]
  .filter((key) => !clientKeys.has(key))
  .sort();

console.log(`Rutas backend encontradas: ${backendRoutes.size}`);
console.log(`Rutas cliente (api.ts) encontradas: ${clientRoutes.length}`);
console.log(`Coincidencias: ${matched.length}`);

if (uncovered.length > 0) {
  console.log('\nRutas backend no consumidas por api.ts (informativo):');
  for (const key of uncovered) {
    console.log(`  - ${key}`);
  }
}

if (missing.length > 0) {
  console.error('\n❌ Rutas de api.ts sin coincidencia exacta en backend:');
  for (const client of missing) {
    console.error(
      `  - línea ${client.line}: ${client.method} ${client.path} (literal: ${client.rawPath})`,
    );
  }
  process.exit(1);
}

console.log('\n✅ Contrato de rutas api.ts ↔ controllers backend OK');
