import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright';

const url = process.env.LAPLACE_TEST_URL || 'http://127.0.0.1:5196/laplace-breaker/';
const options = process.env.LAPLACE_CHROMIUM ? { executablePath: process.env.LAPLACE_CHROMIUM } : {};
const engine = process.env.LAPLACE_BROWSER === 'webkit' ? webkit : chromium;
const browser = await engine.launch(options);
try {
  const context = await browser.newContext({ viewport: { width: 360, height: 800 }, isMobile: true, hasTouch: true });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(url + '#FO04');
  const action = (name, value) =>
    page.locator(`#app [data-action="${name}"]${value ? `[data-value="${value}"]` : ''}`);
  const press = async (name, value) => action(name, value).first().tap();
  const pick = (path, within = '.arena-scroll') => page.locator(`${within} [data-action="pick"][data-value="${path}"]`).tap();
  const local = async (rule, path, within) => {
    await pick(path, within);
    await page.locator(`.context > .context-buttons [data-value="${rule}"]`).tap();
  };
  const submit = () => page.locator('dialog form button.primary').tap();
  const global = async (operation, input) => {
    await press('global', operation);
    await page.locator('dialog [name=operand]').fill(input);
    await submit();
  };

  async function isolateY() {
    await press('direct');
    await local('linearity', 'left');
    await local('evaluate', 'right');
    await local('evaluate', 'left.0');
    await local('scalar', 'left.2');
    await pick('left.2');
    await local('evaluate', 'left.2.1', '.children');
    await pick('left.1');
    await local('substitute', 'left.1.1', '.children');
    await global('add', '1');
    await local('simplify', 'left', '.side-controls');
    await global('divide', 's+2');
    await local('simplify', 'left');
    await local('simplify', 'right');
  }

  await isolateY();
  await local('split', 'right');
  await page.locator('dialog [name=a]').fill('2');
  await page.locator('dialog [name=b]').fill('1');
  await submit();
  assert.match(await page.locator('dialog .dialog-error').innerText(), /ne redonnent pas/);
  await page.locator('dialog [name=b]').fill('-1');
  await submit();
  await press('inverse');
  await local('linearity', 'right');
  await local('scalar', 'right.0');
  await pick('right.0');
  await local('identify', 'right.0.1', '.children');
  await page.locator('dialog [name=value]').fill('0');
  await submit();
  await pick('right.1');
  await local('identify', 'right.1.1', '.children');
  await page.locator('dialog [name=value]').fill('-2');
  await submit();
  await press('validate');
  await page.getByRole('heading', { name: 'Solution vérifiée' }).waitFor();
  await press('writing');
  assert.match(await page.locator('dialog').innerText(), /On ajoute 1|On ajoute 1 à chacun/);
  await page.getByRole('button', { name: 'Fermer' }).tap();

  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  await page.locator('#offline').waitFor();
  await page.waitForFunction(() => navigator.serviceWorker.controller);
  await context.setOffline(true);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.getByRole('heading', { name: 'Solution vérifiée' }).waitFor();
  await context.setOffline(false);
  await page.goto(url + '#FO07');
  await page.getByRole('heading', { name: 'Résonance', exact: true }).waitFor();
  await isolateY();
  await local('factor-poles', 'right');
  await local('split', 'right');
  await page.locator('dialog [name=a]').fill('1');
  await page.locator('dialog [name=b]').fill('1');
  await submit();
  await press('inverse');
  await local('linearity', 'right');
  await local('identify', 'right.0');
  await page.locator('dialog [name=value]').fill('-2');
  await submit();
  await local('identify', 'right.1');
  await page.locator('dialog [name=value]').fill('-2');
  await page.locator('dialog [name=degree]').fill('0');
  await submit();
  assert.match(await page.locator('dialog .dialog-error').innerText(), /degré/);
  await page.locator('dialog [name=degree]').fill('1');
  await submit();
  await press('validate');
  await page.getByRole('heading', { name: 'Solution vérifiée' }).waitFor();

  await page.locator('#home').tap();
  await page.getByRole('link', { name: 'Académie' }).tap();
  await press('lesson', 'direct');
  const rate = (await page.locator('#lesson-question math').textContent()).match(/−(\d+)t/)?.[1];
  assert.ok(rate);
  await page.locator('dialog [name=expression]').fill('1/(s-' + rate + ')');
  await submit();
  assert.match(await page.locator('dialog .lesson-result').innerText(), /équivalentes/);
  await page.locator('dialog [name=expression]').fill('1/(s+' + rate + ')');
  await submit();
  assert.match(await page.locator('dialog .lesson-result').innerText(), /Exact/);
  await page.getByRole('button', { name: 'Fermer' }).tap();
  await page.getByRole('link', { name: 'Maîtrise' }).tap();
  await page.getByRole('heading', { name: 'Maîtrise', exact: true }).waitFor();
  assert.match(await page.locator('.skill-card').filter({ hasText: 'Transformée directe' }).innerText(), /Erreurs rencontrées/);
  await page.getByRole('link', { name: 'Laboratoire' }).tap();
  await page.locator('main select[name=family]').selectOption('R');
  await page.locator('main select[name=leading]').selectOption('N');
  await page.locator('main input[name=seed]').fill('983');
  await page.getByRole('button', { name: 'Démarrer la série', exact: true }).tap();
  const generatedID = new URL(page.url()).hash;
  assert.match(generatedID, /^#G2-R/);
  await press('share');
  assert.equal(new URL(await page.locator('#lab-link').inputValue()).hash, generatedID);
  await page.getByRole('button', { name: 'Fermer' }).tap();
  await press('direct');
  await page.reload({ waitUntil: 'domcontentloaded' });
  assert.equal(await page.locator('.game').getAttribute('data-domain'), 'laplace');
  assert.equal(new URL(page.url()).hash, generatedID);

  await page.goto(url + '#FO01');
  await page.locator('#settings').tap();
  await page.locator('#playmode').selectOption('expert');
  await page.getByRole('button', { name: 'Fermer' }).tap();
  assert.equal(await action('hint').count(), 0);
  await press('direct');
  await pick('left');
  await page.locator('.palette [data-value=linearity]').tap();
  await pick('left.0');
  await page.locator('.palette [data-value=evaluate]').tap();
  await page.locator('dialog [name=construction]').fill('sY+y0');
  await submit();
  assert.match(await page.locator('dialog .dialog-error').innerText(), /signe/);
  await page.locator('dialog [name=construction]').fill('sY-y0');
  await submit();
  assert.equal(await page.locator('dialog').isVisible(), false);
  await page.locator('#install').waitFor();
  if (process.env.LAPLACE_BROWSER === 'webkit') {
    await page.locator('#install').tap();
    await page.getByRole('heading', { name: 'Installer Laplace Breaker' }).waitFor();
    assert.equal(await page.locator('#install-address').inputValue(), url);
    await page.getByRole('button', { name: 'Fermer' }).tap();
  }
  await page.evaluate(() => window.dispatchEvent(new Event('appinstalled')));
  await page.locator('#install').waitFor({ state: 'hidden' });
  assert.equal(await page.locator('#update').isVisible(), true);
  await page.addInitScript(() => Object.defineProperty(navigator, 'standalone', { value: true }));
  await page.reload({ waitUntil: 'domcontentloaded' });
  assert.equal(await page.locator('#install').isVisible(), false);
  assert.equal(await page.locator('#update').isVisible(), true);
  assert.deepEqual(errors, []);
  console.log('FO04 et FO07, académie, laboratoire, mode expert, installation et reprise hors ligne à 360 px');
} finally {
  await browser.close();
}
