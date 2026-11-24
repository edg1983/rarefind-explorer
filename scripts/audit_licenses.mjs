#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';

const ALLOWED_LICENSES = new Set([
  'MIT',
  'MIT-0',
  'Apache-2.0',
  'BSD-2-Clause',
  'BSD-3-Clause',
  'ISC',
  'Zlib',
  'CC0-1.0',
  'CC-BY-4.0',
  '0BSD',
  'Unlicense',
  'BlueOak-1.0.0',
  'Python-2.0',
]);

const FORBIDDEN_PATTERNS = [
  /\bGPL\b/i,
  /\bAGPL\b/i,
  /\bLGPL\b/i,
  /\bMPL\b/i,
  /\bSSPL\b/i,
  /\bEPL\b/i,
  /\bCPL\b/i,
  /\bCDDL\b/i,
  /\bUNKNOWN\b/i,
];

function normalizeLicenseField(raw) {
  if (!raw) return '';
  if (typeof raw === 'string') return raw.trim();
  if (typeof raw === 'object') {
    if (typeof raw.type === 'string') return raw.type.trim();
    if (Array.isArray(raw)) {
      return raw.map((item) => normalizeLicenseField(item)).filter(Boolean).join(' OR ');
    }
  }
  return '';
}

function isPermissiveToken(token) {
  const clean = token.replace(/^\(+|\)+$/g, '').trim();
  if (!clean) return false;
  if (FORBIDDEN_PATTERNS.some((re) => re.test(clean))) {
    return false;
  }
  return ALLOWED_LICENSES.has(clean);
}

function isPermissiveExpression(expr) {
  const trimmed = expr.trim();
  if (!trimmed) return false;

  // Strip outer parentheses if balanced
  let s = trimmed;
  while (s.startsWith('(') && s.endsWith(')')) {
    let depth = 0;
    let balanced = true;
    for (let i = 0; i < s.length; i++) {
      if (s[i] === '(') depth++;
      else if (s[i] === ')') depth--;
      if (depth === 0 && i < s.length - 1) {
        balanced = false;
        break;
      }
    }
    if (!balanced) break;
    s = s.slice(1, -1).trim();
  }

  // Split by top-level OR
  const orParts = splitTopLevel(s, /\s+OR\s+/i);
  if (orParts.length > 1) {
    return orParts.some((part) => isPermissiveExpression(part));
  }

  // Split by top-level AND
  const andParts = splitTopLevel(s, /\s+AND\s+/i);
  if (andParts.length > 1) {
    return andParts.every((part) => isPermissiveExpression(part));
  }

  // Legacy slash syntax e.g. "MIT/Apache-2.0"
  if (s.includes('/') && !s.includes(' ')) {
    return s.split('/').some((part) => isPermissiveToken(part));
  }

  return isPermissiveToken(s);
}

function splitTopLevel(str, regex) {
  const parts = [];
  let depth = 0;
  let lastIdx = 0;
  for (let i = 0; i < str.length; i++) {
    if (str[i] === '(') depth++;
    else if (str[i] === ')') depth--;
    else if (depth === 0) {
      const sub = str.slice(i);
      const m = sub.match(regex);
      if (m && m.index === 0) {
        parts.push(str.slice(lastIdx, i));
        i += m[0].length - 1;
        lastIdx = i + 1;
      }
    }
  }
  parts.push(str.slice(lastIdx));
  return parts.map((p) => p.trim()).filter(Boolean);
}

function readPackageJsonLicense(pkgDir) {
  const pkgJsonPath = path.join(pkgDir, 'package.json');
  if (!fs.existsSync(pkgJsonPath)) return '';
  try {
    const data = JSON.parse(fs.readFileSync(pkgJsonPath, 'utf8'));
    return normalizeLicenseField(data.license || data.licenses);
  } catch {
    return '';
  }
}

const repoRoot = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const lockPath = path.join(repoRoot, 'package-lock.json');

if (!fs.existsSync(lockPath)) {
  console.error(`ERROR: package-lock.json not found at ${lockPath}`);
  process.exit(1);
}

const lockData = JSON.parse(fs.readFileSync(lockPath, 'utf8'));
const packages = lockData.packages;

if (!packages || typeof packages !== 'object') {
  console.error('ERROR: package-lock.json does not contain a v2/v3 "packages" map');
  process.exit(1);
}

const counts = new Map();
const violations = [];
let totalChecked = 0;

for (const [pkgPath, meta] of Object.entries(packages)) {
  if (pkgPath === '') continue; // root package
  totalChecked++;

  let license = normalizeLicenseField(meta.license);
  if (!license) {
    const absDir = path.join(repoRoot, pkgPath);
    license = readPackageJsonLicense(absDir);
  }

  const label = license || 'UNKNOWN';
  counts.set(label, (counts.get(label) || 0) + 1);

  if (!license || !isPermissiveExpression(license)) {
    violations.push({
      package: meta.name || pkgPath,
      path: pkgPath,
      version: meta.version || 'unknown',
      license: label,
    });
  }
}

console.log(`Audited ${totalChecked} npm packages from package-lock.json:`);
for (const [lic, count] of [...counts.entries()].sort((a, b) => b[1] - a[1])) {
  console.log(`  ${lic}: ${count}`);
}

if (violations.length > 0) {
  console.error(`\nLICENSE AUDIT FAILED: ${violations.length} non-permissive or unknown package(s) detected:`);
  for (const v of violations) {
    console.error(`  - ${v.package}@${v.version} (${v.path}): license="${v.license}"`);
  }
  process.exit(1);
}

console.log('\nLICENSE AUDIT PASSED: 0 violations (100% permissive dependencies).');
