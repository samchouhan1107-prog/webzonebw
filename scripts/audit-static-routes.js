const fs = require('node:fs');
const path = require('node:path');

const pages = [
  'index.html', 'er/index.html', 'projects.html', 'resume.html', 'blog.html',
  'soundbox.html', 'about.html', 'paid-service.html', 'pc-cleaner/index.html',
  'contact.html', 'privacy.html', 'cookie-policy.html', 'privacy-center.html',
  'terms.html', 'disclaimer.html'
];
const cleanerPages = [
  'dashboard', 'platform-center', 'system-overview', 'storage-analyzer',
  'temporary-files', 'browser-cleanup', 'scan-system', 'cleanup', 'duplicates',
  'startup-apps', 'large-files', 'downloads-cleaner', 'deep-clean', 'registry-fixer',
  'history', 'settings'
];
const ignoredSchemes = ['http:', 'https:', 'mailto:', 'tel:', 'data:', 'javascript:'];
let failures = 0;

for (const page of pages) {
  if (!fs.existsSync(page)) {
    console.error(`MISSING PAGE ${page}`);
    failures++;
    continue;
  }
  const html = fs.readFileSync(page, 'utf8');
  const missing = [];
  const ids = new Set([...html.matchAll(/\bid\s*=\s*["']([^"']+)["']/gi)].map((match) => match[1]));
  for (const match of html.matchAll(/\bhref\s*=\s*["']([^"']*#[^"']*)["']/gi)) {
    const href = match[1];
    const hashIndex = href.lastIndexOf('#');
    const reference = href.slice(0, hashIndex);
    const hash = href.slice(hashIndex + 1);
    if (!hash || hash.startsWith('/')) continue;
    const targetRef = reference.split(/[?#]/, 1)[0];
    const targetPage = targetRef
      ? (targetRef.startsWith('/') ? path.resolve(targetRef.slice(1)) : path.resolve(path.dirname(page), decodeURIComponent(targetRef)))
      : path.resolve(page);
    const targetFile = fs.existsSync(targetPage) && fs.statSync(targetPage).isDirectory()
      ? path.join(targetPage, 'index.html')
      : targetPage;
    if (path.resolve(targetFile) === path.resolve(page) && !ids.has(decodeURIComponent(hash))) {
      missing.push(`missing #${hash}`);
    }
  }
  for (const match of html.matchAll(/\b(?:href|src)\s*=\s*["']([^"']+)["']/gi)) {
    const reference = match[1].trim();
    if (!reference || reference.startsWith('#') || ignoredSchemes.some((scheme) => reference.toLowerCase().startsWith(scheme))) continue;
    const localPath = reference.split(/[?#]/, 1)[0];
    if (!localPath) continue;
    const decodedPath = decodeURIComponent(localPath);
    const target = decodedPath.startsWith('/')
      ? path.resolve(decodedPath.slice(1))
      : path.resolve(path.dirname(page), decodedPath);
    const resolvedTarget = fs.existsSync(target) && fs.statSync(target).isDirectory()
      ? path.join(target, 'index.html')
      : target;
    if (!fs.existsSync(resolvedTarget)) missing.push(reference);
  }
  if (missing.length) {
    failures += missing.length;
    console.error(`${page}: ${missing.length} missing local reference(s): ${missing.join(', ')}`);
  } else {
    console.log(`${page}: local href/src targets exist`);
  }
}

for (const name of cleanerPages) {
  const page = `pc-cleaner/pages/${name}.html`;
  if (!fs.existsSync(page)) {
    console.error(`PC CLEANER ROUTE MISSING ${page}`);
    failures++;
  } else {
    console.log(`PC Cleaner route ${name}: page exists`);
  }
}

const router = fs.readFileSync('pc-cleaner/assets/js/pc-cleaner-router.js', 'utf8');
const configuredRoutes = [...router.matchAll(/"([a-z-]+)"/g)]
  .map((match) => match[1])
  .filter((name) => cleanerPages.includes(name));
for (const route of cleanerPages) {
  if (!configuredRoutes.includes(route)) {
    console.error(`PC CLEANER ROUTE NOT CONFIGURED ${route}`);
    failures++;
  }
}

if (failures) process.exitCode = 1;
