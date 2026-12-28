#!/usr/bin/env node
/**
 * Prueba de humo end-to-end para Copiloto SG-SST.
 * Solo usa APIs nativas de Node >= 20 (fetch, FormData, fs, path, os).
 *
 * Flujo:
 *   1. Login demo (POST /auth/login)
 *   2. Perfil y multiempresa (GET /auth/me, GET /organizations, GET /organizations/:id)
 *   3. Crear y listar operario (opcional con --skip-worker)
 *   4. Simular reporte WhatsApp de texto (POST /organizations/:orgId/reports/simulate)
 *   5. Poll hasta que la IA/BullMQ termine y verificar OTP demo
 *   6. Descargar PDF (?download=1) y validar status/content-type/magic bytes
 *   7. Exportar ZIP de auditoría con startDate/endDate y validar status/content-type
 *   8. (Opcional, --register) Registrar cuenta temporal y volver a hacer login
 */

import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const args = new Set(process.argv.slice(2));

if (args.has('--help') || args.has('-h')) {
  console.log(`Uso:
  API_URL=http://localhost:3001/api \\
  DEMO_EMAIL=consultor@sgsst.co DEMO_PASSWORD='SstAdmin2026*' \\
  node scripts/smoke-api.mjs [--skip-worker] [--register]

Variables de entorno:
  API_URL                  URL base de la API (default: http://localhost:3001/api)
  DEMO_EMAIL               Correo demo (default: consultor@sgsst.co)
  DEMO_PASSWORD            Contraseña demo (default: SstAdmin2026*)
  ORGANIZATION_ID          Organización a usar (opcional)
  ORGANIZATION_NIT         NIT de la organización a usar (opcional)
  WORKER_ID                Trabajador existente si se usa --skip-worker (opcional)
  SMOKE_OUTPUT_DIR         Carpeta para PDF/ZIP descargados (default: <tmp>/sgsst-smoke)
  SMOKE_POLL_TIMEOUT_MS    Timeout de procesamiento IA (default: 90000)
  SMOKE_POLL_INTERVAL_MS   Intervalo de polling (default: 1500)

Flags:
  --skip-worker            No crea trabajador; usa uno activo existente
  --register               Prueba adicional de POST /auth/register + login
  --help                   Muestra esta ayuda
`);
  process.exit(0);
}

if (typeof fetch !== 'function' || typeof FormData !== 'function') {
  console.error('[ERROR] Se requiere Node.js >= 18/20 con fetch y FormData globales.');
  process.exit(1);
}

const API_URL = (
  process.env.API_URL ??
  process.env.NEXT_PUBLIC_API_URL ??
  'http://localhost:3001/api'
).replace(/\/+$/, '');

const DEMO_EMAIL = process.env.DEMO_EMAIL ?? process.env.SMOKE_EMAIL ?? 'consultor@sgsst.co';
const DEMO_PASSWORD =
  process.env.DEMO_PASSWORD ?? process.env.SMOKE_PASSWORD ?? 'SstAdmin2026*';
const OUTPUT_DIR =
  process.env.SMOKE_OUTPUT_DIR ?? path.join(os.tmpdir(), 'sgsst-smoke');
const POLL_TIMEOUT_MS = Number(process.env.SMOKE_POLL_TIMEOUT_MS ?? 90000);
const POLL_INTERVAL_MS = Number(process.env.SMOKE_POLL_INTERVAL_MS ?? 1500);
const SKIP_WORKER = args.has('--skip-worker');
const TEST_REGISTER = args.has('--register');

class ApiError extends Error {
  constructor(message, status, body) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.body = body;
  }
}

function logStep(step, message) {
  console.log(`\n[${step}] ${message}`);
}

function logOk(message) {
  console.log(`  ✓ ${message}`);
}

function assert(condition, message) {
  if (!condition) {
    throw new Error(`Assertion failed: ${message}`);
  }
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function errorMessageFromPayload(payload, status) {
  if (payload && typeof payload === 'object' && 'message' in payload) {
    const msg = payload.message;
    if (Array.isArray(msg)) return msg.join('. ');
    if (typeof msg === 'string' && msg.trim()) return msg;
  }
  if (typeof payload === 'string' && payload.trim()) return payload.trim();
  return `HTTP ${status}`;
}

async function fetchOrThrow(url, init) {
  try {
    return await fetch(url, init);
  } catch (error) {
    throw new Error(
      `No se pudo conectar con ${url}: ${error instanceof Error ? error.message : String(error)}. ` +
        'Verifica que la API esté levantada y que API_URL sea correcto.',
    );
  }
}

async function requestJson(method, routePath, { token, body, formData } = {}) {
  const headers = { Accept: 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  let payload;
  if (formData) {
    payload = formData;
  } else if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }

  const response = await fetchOrThrow(`${API_URL}${routePath}`, {
    method,
    headers,
    body: payload,
  });

  const text = await response.text();
  let parsed = null;
  if (text) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = text;
    }
  }

  if (!response.ok) {
    const detail = errorMessageFromPayload(parsed, response.status);
    throw new ApiError(
      `${method} ${routePath} -> HTTP ${response.status}: ${detail}`,
      response.status,
      parsed,
    );
  }
  return parsed;
}

async function requestBinary(method, routePath, { token } = {}) {
  const headers = { Accept: '*/*' };
  if (token) headers.Authorization = `Bearer ${token}`;

  const response = await fetchOrThrow(`${API_URL}${routePath}`, {
    method,
    headers,
  });
  const arrayBuffer = await response.arrayBuffer();
  const buffer = Buffer.from(arrayBuffer);

  if (!response.ok) {
    const text = buffer.toString('utf8');
    let parsed = text;
    try {
      parsed = JSON.parse(text);
    } catch {
      // body no JSON
    }
    const detail = errorMessageFromPayload(parsed, response.status);
    throw new ApiError(
      `${method} ${routePath} -> HTTP ${response.status}: ${detail}`,
      response.status,
      parsed,
    );
  }

  return {
    status: response.status,
    contentType: response.headers.get('content-type') ?? '',
    contentDisposition: response.headers.get('content-disposition') ?? '',
    buffer,
  };
}

function parseFilename(disposition) {
  if (!disposition) return null;
  const utf8 = /filename\*\s*=\s*(?:UTF-8'')?([^;]+)/i.exec(disposition);
  if (utf8?.[1]) {
    const raw = utf8[1].trim().replace(/^"|"$/g, '');
    try {
      return decodeURIComponent(raw);
    } catch {
      return raw;
    }
  }
  const quoted = /filename\s*=\s*"([^"]+)"/i.exec(disposition);
  if (quoted?.[1]) return quoted[1];
  const plain = /filename\s*=\s*([^;]+)/i.exec(disposition);
  return plain?.[1]?.trim() ?? null;
}

function uniqueSuffix() {
  return `${Date.now()}-${Math.floor(Math.random() * 900 + 100)}`;
}

function generateColombianMobile() {
  const prefix = Math.floor(Math.random() * 10);
  const rest = String(Date.now()).slice(-8);
  return `3${prefix}${rest}`; // 10 dígitos: se normaliza a 57...
}

async function main() {
  console.log(`Copiloto SG-SST · Smoke E2E`);
  console.log(`API_URL: ${API_URL}`);
  console.log(`Salida:  ${OUTPUT_DIR}`);
  await fs.mkdir(OUTPUT_DIR, { recursive: true });

  // 1. Login demo
  logStep(1, 'Login demo (POST /auth/login)');
  const auth = await requestJson('POST', '/auth/login', {
    body: { email: DEMO_EMAIL, password: DEMO_PASSWORD },
  });
  assert(auth && typeof auth.accessToken === 'string', 'login debe devolver accessToken');
  assert(auth.user && auth.user.email, 'login debe devolver user');
  assert(Array.isArray(auth.organizations), 'login debe devolver organizations[]');
  const token = auth.accessToken;
  logOk(`Autenticado como ${auth.user.email} (${auth.user.role})`);
  logOk(`Organizaciones en login: ${auth.organizations.length}`);

  // 2. GET /auth/me y listado/cambio de empresa
  logStep(2, 'Perfil y multiempresa (GET /auth/me, GET /organizations)');
  const me = await requestJson('GET', '/auth/me', { token });
  assert(me && me.email === auth.user.email, '/auth/me debe devolver el mismo usuario');
  assert(Array.isArray(me.organizations), '/auth/me debe devolver organizations[]');
  logOk(`GET /auth/me OK · ${me.fullName} · ${me.organizations.length} empresa(s)`);

  const organizations = await requestJson('GET', '/organizations', { token });
  assert(Array.isArray(organizations), 'GET /organizations debe devolver un array');

  let targetOrg = null;
  if (process.env.ORGANIZATION_ID) {
    targetOrg = organizations.find((o) => o.id === process.env.ORGANIZATION_ID);
    if (!targetOrg) {
      throw new Error(
        `ORGANIZATION_ID=${process.env.ORGANIZATION_ID} no está entre las empresas accesibles del usuario.`,
      );
    }
  } else if (process.env.ORGANIZATION_NIT) {
    targetOrg = organizations.find((o) => o.nit === process.env.ORGANIZATION_NIT);
    if (!targetOrg) {
      throw new Error(
        `ORGANIZATION_NIT=${process.env.ORGANIZATION_NIT} no está entre las empresas accesibles del usuario.`,
      );
    }
  } else {
    targetOrg = organizations[0] ?? null;
  }

  if (!targetOrg) {
    throw new Error(
      'El usuario demo no tiene empresas accesibles. Ejecuta el seed o define DEMO_EMAIL/DEMO_PASSWORD con una cuenta que tenga al menos una empresa.',
    );
  }
  assert(typeof targetOrg.id === 'string', 'La empresa seleccionada debe tener id');

  // Verifica lectura de empresa seleccionada
  const orgDetail = await requestJson('GET', `/organizations/${targetOrg.id}`, {
    token,
  });
  assert(orgDetail.id === targetOrg.id, 'GET /organizations/:id debe devolver la empresa solicitada');
  logOk(`Empresa activa: ${targetOrg.name} (NIT ${targetOrg.nit})`);

  // "Cambio de empresa": si hay otra empresa accesible, valida acceso y vuelve a la activa
  if (organizations.length > 1) {
    const otherOrg = organizations.find((o) => o.id !== targetOrg.id);
    if (otherOrg) {
      const otherDetail = await requestJson('GET', `/organizations/${otherOrg.id}`, {
        token,
      });
      assert(
        otherDetail.id === otherOrg.id,
        'El cambio de empresa debe permitir consultar otra organización del usuario',
      );
      logOk(`Cambio de empresa verificado: ${otherOrg.name} (${otherOrg.id})`);
    }
  } else {
    logOk('Solo hay una empresa accesible; cambio de empresa no aplica');
  }

  // 3. Operario: crear / listar
  logStep(3, 'Operario (crear y listar)');
  let worker = null;
  if (SKIP_WORKER) {
    if (process.env.WORKER_ID) {
      worker = await requestJson(
        'GET',
        `/organizations/${targetOrg.id}/workers/${process.env.WORKER_ID}`,
        { token },
      );
    } else {
      const workers = await requestJson(
        'GET',
        `/organizations/${targetOrg.id}/workers`,
        { token },
      );
      worker = (workers ?? []).find((w) => w.isActive) ?? null;
    }
    assert(worker?.id, 'No hay trabajador activo; quita --skip-worker o define WORKER_ID');
    logOk(`Usando trabajador existente: ${worker.fullName} (${worker.id})`);
  } else {
    const suffix = uniqueSuffix();
    const phone10 = generateColombianMobile();
    const createdWorker = await requestJson(
      'POST',
      `/organizations/${targetOrg.id}/workers`,
      {
        token,
        body: {
          fullName: `Operario Smoke QA ${suffix}`,
          documentNumber: `QA-${suffix}`,
          phoneNumber: phone10,
          jobTitle: 'Auxiliar SST (prueba E2E)',
          area: 'Pruebas automatizadas',
          eppStatus: 'PENDING',
          eppNotes: 'Registro temporal creado por scripts/smoke-api.mjs',
        },
      },
    );
    assert(createdWorker?.id, 'POST /workers debe devolver el trabajador creado');
    assert(
      createdWorker.phoneNumber === `57${phone10}`,
      `El teléfono debe normalizarse a 57XXXXXXXXXX (recibido: ${createdWorker.phoneNumber})`,
    );
    worker = createdWorker;
    logOk(
      `Operario creado: ${worker.fullName} · ${worker.id} · +${worker.phoneNumber}`,
    );

    const workerDetail = await requestJson(
      'GET',
      `/organizations/${targetOrg.id}/workers/${worker.id}`,
      { token },
    );
    assert(workerDetail.id === worker.id, 'GET /workers/:id debe devolver el trabajador creado');

    const workersList = await requestJson(
      'GET',
      `/organizations/${targetOrg.id}/workers?search=${encodeURIComponent(createdWorker.documentNumber)}`,
      { token },
    );
    assert(Array.isArray(workersList), 'GET /workers debe devolver un array');
    assert(
      workersList.some((w) => w.id === worker.id),
      'El trabajador creado debe aparecer en GET /workers?search=...',
    );
    logOk(`Listado verificado (${workersList.length} coincidencia(s) por documento)`);
  }

  // 4. Simular reporte de texto
  logStep(4, 'Simular reporte WhatsApp de texto (POST /reports/simulate)');
  const form = new FormData();
  form.append('workerId', worker.id);
  form.append(
    'text',
    `Reporte E2E ${uniqueSuffix()}: se observa cable pelado y tablero eléctrico sin señalización en el área de pruebas, riesgo de contacto eléctrico.`,
  );
  const createdReport = await requestJson(
    'POST',
    `/organizations/${targetOrg.id}/reports/simulate`,
    { token, formData: form },
  );
  assert(createdReport?.id, 'simulate debe devolver el reporte creado');
  assert(createdReport.reportCode, 'simulate debe devolver reportCode');
  logOk(`Reporte encolado: ${createdReport.reportCode} (${createdReport.id})`);

  // 5. Esperar procesamiento IA/BullMQ y verificar OTP
  logStep(5, 'Esperando procesamiento IA y verificando OTP');
  const deadline = Date.now() + POLL_TIMEOUT_MS;
  let report = await requestJson(
    'GET',
    `/organizations/${targetOrg.id}/reports/${createdReport.id}`,
    { token },
  );

  while (
    report.processingStatus === 'PENDING' ||
    report.processingStatus === 'PROCESSING'
  ) {
    if (Date.now() > deadline) {
      throw new Error(
        `Timeout (${POLL_TIMEOUT_MS} ms) esperando procesamiento del reporte ${createdReport.reportCode}. ` +
          `Estado actual: ${report.processingStatus}. Verifica que Redis esté activo y que la API/worker BullMQ esté corriendo.`,
      );
    }
    await sleep(POLL_INTERVAL_MS);
    report = await requestJson(
      'GET',
      `/organizations/${targetOrg.id}/reports/${createdReport.id}`,
      { token },
    );
  }

  if (report.processingStatus === 'FAILED') {
    throw new Error(
      `El procesamiento IA falló para ${report.reportCode}: ${report.processingError ?? 'sin detalle'}`,
    );
  }
  assert(
    report.processingStatus === 'COMPLETED',
    `Estado inesperado de procesamiento: ${report.processingStatus}`,
  );
  assert(report.pdfKey, 'El reporte completado debe tener pdfKey');
  assert(
    typeof report.otpCode === 'string' && /^\d{6}$/.test(report.otpCode),
    `El reporte debe tener un otpCode demo de 6 dígitos (recibido: ${report.otpCode})`,
  );
  logOk(
    `Reporte completado: "${report.title}" · riesgo ${report.riskLevel} · OTP ${report.otpCode}`,
  );

  const signedReport = await requestJson(
    'POST',
    `/organizations/${targetOrg.id}/reports/${report.id}/verify-otp`,
    { token, body: { otpCode: report.otpCode } },
  );
  assert(
    signedReport.signatureStatus === 'SIGNED_OTP',
    `verify-otp debe dejar signatureStatus=SIGNED_OTP (recibido: ${signedReport.signatureStatus})`,
  );
  assert(signedReport.signedAt, 'verify-otp debe estampar signedAt');
  logOk(`OTP verificado · firma: ${signedReport.signatureStatus}`);

  // 6. Descargar PDF
  logStep(6, 'Descarga de PDF (GET /reports/:id/pdf?download=1)');
  const pdfRes = await requestBinary(
    'GET',
    `/organizations/${targetOrg.id}/reports/${report.id}/pdf?download=1`,
    { token },
  );
  assert(pdfRes.status === 200, `PDF debe responder 200 (recibido: ${pdfRes.status})`);
  assert(
    pdfRes.contentType.toLowerCase().includes('application/pdf'),
    `PDF debe responder Content-Type application/pdf (recibido: ${pdfRes.contentType})`,
  );
  assert(
    pdfRes.contentDisposition.toLowerCase().startsWith('attachment'),
    `PDF con download=1 debe ser attachment (recibido: ${pdfRes.contentDisposition || 'sin header'})`,
  );
  const pdfFilename =
    parseFilename(pdfRes.contentDisposition) ?? `${report.reportCode}.pdf`;
  assert(
    pdfFilename.endsWith('.pdf'),
    `Content-Disposition debe incluir un archivo .pdf (recibido: ${pdfFilename})`,
  );
  assert(
    pdfRes.buffer.subarray(0, 5).toString('latin1') === '%PDF-',
    'El cuerpo del PDF debe iniciar con %PDF-',
  );
  const pdfPath = path.join(OUTPUT_DIR, pdfFilename);
  await fs.writeFile(pdfPath, pdfRes.buffer);
  logOk(
    `PDF válido (${pdfRes.buffer.length} bytes) · ${pdfFilename} -> ${pdfPath}`,
  );

  // 7. Exportar ZIP con rango de fechas
  logStep(7, 'Exportación ZIP (GET /reports/export-zip?startDate&endDate)');
  const todayUtc = new Date().toISOString().slice(0, 10);
  const zipRes = await requestBinary(
    'GET',
    `/organizations/${targetOrg.id}/reports/export-zip?startDate=${todayUtc}&endDate=${todayUtc}`,
    { token },
  );
  assert(zipRes.status === 200, `ZIP debe responder 200 (recibido: ${zipRes.status})`);
  assert(
    /zip/i.test(zipRes.contentType),
    `ZIP debe responder Content-Type application/zip (recibido: ${zipRes.contentType})`,
  );
  assert(
    /attachment/i.test(zipRes.contentDisposition),
    `ZIP debe ser attachment (recibido: ${zipRes.contentDisposition || 'sin header'})`,
  );
  const zipFilename =
    parseFilename(zipRes.contentDisposition) ?? `Auditoria_${targetOrg.nit}.zip`;
  assert(zipFilename.endsWith('.zip'), `El ZIP debe terminar en .zip (recibido: ${zipFilename})`);
  assert(
    zipRes.buffer[0] === 0x50 && zipRes.buffer[1] === 0x4b,
    'El cuerpo del ZIP debe iniciar con la firma PK',
  );
  const zipPath = path.join(OUTPUT_DIR, zipFilename);
  await fs.writeFile(zipPath, zipRes.buffer);
  logOk(
    `ZIP válido (${zipRes.buffer.length} bytes) · ${zipFilename} -> ${zipPath}`,
  );

  // 8. Registro opcional
  if (TEST_REGISTER) {
    logStep(8, 'Registro temporal (POST /auth/register) y login');
    const suffix = uniqueSuffix();
    const email = `qa.smoke.${suffix}@sgsst.co`;
    const password = 'SmokePass2026*';
    const registered = await requestJson('POST', '/auth/register', {
      body: {
        email,
        password,
        fullName: `QA Smoke ${suffix}`,
        organizationName: `Empresa QA Smoke ${suffix}`,
        organizationNit: `QA-${suffix}`,
      },
    });
    assert(
      registered?.accessToken && registered.user?.email === email,
      'register debe devolver accessToken y usuario',
    );
    assert(
      Array.isArray(registered.organizations) && registered.organizations.length === 1,
      'register con organizationName/NIT debe crear y devolver 1 organización',
    );
    const relogin = await requestJson('POST', '/auth/login', {
      body: { email, password },
    });
    assert(relogin?.accessToken, 'login con la cuenta recién registrada debe funcionar');
    logOk(`Registro + login OK · cuenta temporal: ${email}`);
  }

  console.log('\nSMOKE E2E COMPLETADO ✅');
  console.log(
    JSON.stringify(
      {
        apiUrl: API_URL,
        organization: { id: targetOrg.id, name: targetOrg.name, nit: targetOrg.nit },
        worker: { id: worker.id, fullName: worker.fullName },
        report: {
          id: report.id,
          reportCode: report.reportCode,
          processingStatus: report.processingStatus,
          signatureStatus: signedReport.signatureStatus,
          riskLevel: report.riskLevel,
        },
        outputs: { pdfPath, zipPath },
      },
      null,
      2,
    ),
  );
}

main().catch((error) => {
  console.error('\nSMOKE E2E FALLÓ ❌');
  console.error(error instanceof Error ? error.message : String(error));
  if (error instanceof ApiError && error.body !== undefined) {
    console.error('Detalle API:', JSON.stringify(error.body));
  }
  process.exit(1);
});
