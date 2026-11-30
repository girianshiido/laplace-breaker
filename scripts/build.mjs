import { spawnSync } from 'node:child_process';
import { cp, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';

const tsc = spawnSync(process.execPath, ['node_modules/typescript/bin/tsc'], { stdio: 'inherit' });
if (tsc.status !== 0) process.exit(tsc.status ?? 1);
await mkdir('docs', { recursive: true });
await cp('public', 'docs', { recursive: true });
await writeFile('docs/.nojekyll', '');
async function walk(dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  return (await Promise.all(entries.map(e => e.isDirectory() ? walk(`${dir}/${e.name}`) : `${dir}/${e.name}`))).flat();
}
const files = (await walk('docs')).filter(file => !/\/(?:sw.js|release.json|\.nojekyll)$/.test(file)).sort();
const hash = createHash('sha256');
for (const file of files) {
  hash.update(file).update('\0').update(await readFile(file)).update('\0');
}
const revision = hash.digest('hex').slice(0, 20);
const cache = 'laplace-breaker-' + revision;
const urls = files.map(file => './' + file.slice(5));
await writeFile('docs/release.json', JSON.stringify({ revision, urls }) + '\n');
await writeFile('docs/sw.js', `const CACHE = ${JSON.stringify(cache)};
const FILES = ${JSON.stringify([...urls, './release.json'])};
const ROOT = new URL('./', self.location);
const entry = new URL('./index.html', ROOT);
self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(storage => storage.addAll(FILES.map(url => new Request(new URL(url, ROOT), { cache: 'reload' })))));
});
self.addEventListener('message', event => {
  if (event.data?.type === 'SKIP_WAITING') event.waitUntil(self.skipWaiting());
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    await self.clients.claim();
    for (const name of await caches.keys()) {
      if (name.startsWith('laplace-breaker-') && name !== CACHE) await caches.delete(name);
    }
  })());
});
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== ROOT.origin || !url.pathname.startsWith(ROOT.pathname)) return;
  if (event.request.mode === 'navigate') {
    event.respondWith(caches.open(CACHE).then(async storage => await storage.match(entry) ?? fetch(event.request)));
  } else {
    event.respondWith(caches.open(CACHE).then(async storage => await storage.match(event.request, { ignoreSearch: true }) ?? fetch(event.request)));
  }
});
`);
console.log(`Build ${revision} · ${files.length} fichiers précachés`);
