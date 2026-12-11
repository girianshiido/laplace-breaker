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
  const panelFor = { global: 'equation', swap: 'equation', undo: 'game', redo: 'game',
    hint: 'game', formula: 'game', history: 'game', restart: 'game', share: 'game' };
  const press = async (name, value) => {
    const button = action(name, value).first();
    const panel = action('tool-panel', panelFor[name]);
    if (panelFor[name] && !await button.isVisible() && await panel.isVisible()) await panel.tap();
    await button.tap();
  };
  const pick = (path, within = '.arena-scroll') => {
    const target = page.locator(`${within} [data-action="pick"][data-value="${path}"]`);
    return within === '.arena-scroll' ? target.press('Enter') : target.tap();
  };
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

  const touch = engine === chromium ? await context.newCDPSession(page) : undefined;
  async function gesture(locator, target, hold = false, inspect, offset = { x: 0, y: 0 }) {
    await locator.scrollIntoViewIfNeeded();
    const box = await locator.boundingBox();
    assert.ok(box);
    const start = { x: Math.round(box.x + box.width / 2 + offset.x), y: Math.round(box.y + box.height / 2 + offset.y) };
    const finish = target(start);
    if (await locator.getAttribute('data-grip') === 'right.0.0.0') {
      await page.evaluate(({x,y}) => {
        const element = e => [e?.tagName,e?.getAttribute('data-grip'),e?.closest('[data-grip]')?.getAttribute('data-grip'),e?.closest('.math-token')?.getAttribute('data-value')];
        window.dragDiagnostic = {x,y,viaPoint:element(document.elementFromPoint(x,y)), parents:document.elementsFromPoint(x,y).slice(0,8).map(element)};
        addEventListener('pointerdown', e => { window.dragDiagnostic.pointer = [e.clientX,e.clientY,element(e.target)]; }, {once:true,capture:true});
      }, start);
    }
    if (touch) {
      await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ ...start, id: 1 }] });
    } else {
      await page.mouse.move(start.x, start.y);
      await page.mouse.down();
    }
    if (hold) await page.locator('.equation.dragging').waitFor({ timeout: 2000 });
    if (inspect) await inspect();
    if (touch) {
      await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ ...finish, id: 1 }] });
      await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    } else {
      await page.mouse.move(finish.x, finish.y, { steps: 8 });
      await page.mouse.up();
    }
  }

  async function isolateY() {
    await press('direct');
    await local('linearity', 'left');

    await local('evaluate', 'left.0');
    const alignment = await page.locator('.play-equation').evaluate(board => {
      const area = board.closest('.arena-scroll').getBoundingClientRect();
      const right = board.querySelector('.side:last-child math').getBoundingClientRect();
      const sign = board.querySelector('[data-term-sign="left.1"]').getBoundingClientRect();
      const first = board.querySelector('[data-value="left.0"] math').getBoundingClientRect();
      const second = board.querySelector('[data-value="left.1"] math').getBoundingClientRect();
      return { visible: right.left >= area.left && right.right <= area.right,
        offset: Math.abs((sign.left + sign.right - first.right - second.left) / 2) };
    });
    assert.ok(alignment.visible, 'Le membre droit doit être visible après la formule de dérivation.');
    assert.ok(alignment.offset <= 2, `Le moins est décalé de ${alignment.offset} px.`);
    await local('evaluate', 'right');
    await local('scalar', 'left.2');
    await pick('left.2');
    await local('evaluate', 'left.2.1', '.children');
    await pick('left.1');
    await local('substitute', 'left.1.1', '.children');
    await global('add', '1');
    await local('simplify', 'left', '.side-controls');
    const equal = await page.locator('.arena .equal').boundingBox();
    assert.ok(equal);
    const factor = page.locator('.arena [data-grip="left.0"]');
    const revision = () => page.evaluate(() => JSON.parse(localStorage.getItem('laplace-breaker-v1')).sessions[location.hash.slice(1)].actions.length);
    const before = await revision();
    const checkPreview = async () => {
      assert.equal(await page.locator('.arena .equal').innerText(), '⋯');
      assert.equal(await page.locator('.drag-preview').textContent(), 'Y(s)');
      assert.equal(await factor.isVisible(), false);
      assert.equal(await revision(), before);
    };
    await gesture(factor, p => ({ x: p.x, y: p.y - 12 }), true, checkPreview);
    assert.equal(await page.locator('.arena .equal').innerText(), '=');
    assert.equal(await factor.isVisible(), true);
    assert.equal(await revision(), before);
    await gesture(factor, p => ({ x: Math.round(equal.x + equal.width + 26), y: p.y }), true, checkPreview);
    assert.equal(await page.locator('.drag-preview').count(), 0);
    assert.equal(await page.locator('.arena .equal').innerText(), '=');

    assert.match(await page.locator('.arena .side').first().textContent(), /Y/);
    assert.match(await page.locator('.feedback').textContent(), /On divise/);
    await local('simplify', 'right');
  }

  for (const viewport of [{ width: 320, height: 568 }, { width: 375, height: 667 },
    { width: 568, height: 320 }, { width: 667, height: 375 }, { width: 844, height: 390 }]) {
    await page.setViewportSize(viewport);
    for (const [panel, selector] of [['game', '.utility [data-action=formula]'],
      ['equation', '.global-tools [data-action=global]'], ['block', '#palette summary']]) {
      await action('tool-panel', panel).tap();
      const bounds = await page.evaluate(selector => {
        const rect = element => element.getBoundingClientRect();
        const arena = rect(document.querySelector('.arena-scroll'));
        const control = rect(document.querySelector(selector));
        return { visible: arena.height >= 44 && arena.top >= 0 && arena.bottom <= innerHeight
          && control.top >= 0 && control.bottom <= innerHeight, scroll: document.scrollingElement.scrollHeight,
          height: innerHeight, landscape: innerWidth > innerHeight, sideBySide: control.left > arena.right };
      }, selector);
      assert.ok(bounds.visible, `${panel} et l’équation visibles à ${viewport.width} × ${viewport.height}`);
      assert.ok(bounds.scroll <= bounds.height, 'Le document ne doit pas défiler pendant la résolution.');
      if (bounds.landscape) assert.ok(bounds.sideBySide, 'Les commandes restent à droite en paysage.');
    }
  }
  await page.setViewportSize({ width: 667, height: 375 });
  await press('direct');
  await local('linearity', 'left', '.side-controls');
  assert.match(await page.locator('.feedback').textContent(), /linéarité|scinde/);
  await press('undo');
  await press('undo');
  await page.setViewportSize({ width: 360, height: 800 });
  await press('problem');
  await page.getByRole('heading', { name: 'Énoncé et conditions initiales' }).waitFor();
  await page.getByRole('button', { name: 'Fermer' }).tap();

  await isolateY();
  await local('split', 'right');
  await page.locator('dialog [data-work=alternative]').tap();
  await page.locator('dialog [name=a]').fill('2');
  await page.locator('dialog [name=b]').fill('1');
  await submit();
  assert.match(await page.locator('dialog .dialog-error').innerText(), /ne redonnent pas/);
  await page.locator('dialog [name=b]').fill('-1');
  await submit();
  const minus = page.locator('.arena .side').last().locator('.operator-sign');
  assert.equal(await minus.innerText(), '−');
  const midpoint = await page.locator('.arena .side').last().evaluate(side => {
    const [left, right] = Array.from(side.querySelectorAll('mfrac'), node => node.getBoundingClientRect());
    const sign = side.querySelector('.operator-sign').getBoundingClientRect();
    return Math.abs((sign.left + sign.right - left.right - right.left) / 2);
  });
  assert.ok(midpoint <= 1, `Le signe moins est décalé de ${midpoint} px.`);
  await press('inverse');
  await local('linearity', 'right');
  const inverseCoefficient = page.locator('.arena [data-grip="right.0.0.0"]');
  await gesture(inverseCoefficient, p => ({ x: p.x, y: p.y - 78 }), true, async () => {
    assert.equal(await page.locator('.arena .equal').innerText(), '⋯', JSON.stringify(await page.evaluate(() => window.dragDiagnostic)));
    assert.equal(await page.locator('.laplace-ghost').textContent(), '2');
    assert.match(await page.locator('.drag-preview').textContent(), /ℒ−1\(1s\)/);
    assert.equal(await inverseCoefficient.isVisible(), false);
  });
  assert.match(await page.locator('.feedback').textContent(), /on sort le coefficient/);
  assert.equal(await page.locator('.arena .equal').innerText(), '=');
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
  await page.locator('#offline:not([hidden])').waitFor({ state: 'attached' });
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
  await page.locator('dialog [data-work=alternative]').tap();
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
  await press('lesson', 'fractions');
  await page.locator('#example-decomposition').tap();
  const work = command => page.locator(`[data-work="${command}"]`).tap();
  const piece = path => page.locator(`.workshop-fraction [data-work-piece="${path}"]`).tap();
  await piece('right.0');
  await piece('right.1');
  assert.equal(await page.locator('.workshop-hit[aria-pressed=true]').count(), 2);
  await work('join');
  await piece('right.0.0');
  await work('expand');
  await piece('right.0.2');
  await work('expand');
  await piece('right.0.0');
  await piece('right.0.2');
  await work('factor');
  await work('identify');
  const row = (n, term) => page.locator(`[data-system-row="${n}"] button[data-value="${term}"]`).tap();
  assert.match(await page.locator('[data-system-row="0"]').textContent(), /a\+b=2/);
  assert.match(await page.locator('[data-system-row="1"]').textContent(), /2a\+b=3/);
  await row(0, 'left.1'); await work('system-move');
  await row(0, 'left.0'); await work('system-substitute-0');
  await row(1, 'left.0'); await work('system-expand');
  await row(1, 'left.1'); await row(1, 'left.2'); await work('system-merge');
  await row(1, 'left.0'); await work('system-move');
  await row(1, 'left.0'); await work('system-divide');
  await row(1, 'left.0'); await work('system-substitute-1');
  await work('complete');
  assert.match(await page.locator('dialog').textContent(), /a = 1 et b = 1/);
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

  await page.goto(url + '#FO03');
  await press('direct');
  const plus = page.locator('.arena [data-sum-grip="left.0.1"]');
  await gesture(plus, p => ({ x: p.x + 30, y: p.y }), true, async () => {
    assert.equal(await page.locator('.laplace-ghost').textContent(), '+');
    assert.equal(await plus.isVisible(), false);
    assert.equal(await page.locator('.arena .equal').innerText(), '⋯');
  });
  assert.equal(await plus.isVisible(), true);
  assert.equal(await page.locator('.arena .equal').innerText(), '=');
  await gesture(plus, p => ({ x: p.x, y: p.y - 26 }));
  assert.match(await page.locator('.feedback').textContent(), /scinde la transformée/);
  await gesture(page.locator('.arena [data-grip="left.0.0.0"]'), p => ({ x: 4, y: p.y }));
  assert.match(await page.locator('.feedback').textContent(), /on sort le coefficient/);
  await page.goto(url + '#SO03');
  await page.getByRole('heading', { name: 'Oscillations libres', exact: true }).waitFor();
  assert.match(await page.locator('#problem p').textContent(), /y′\(0\)=−2/);
  await action('direct').press('Enter');
  assert.equal(await page.locator('.game').getAttribute('data-domain'), 'laplace',
    await page.locator('.feedback').textContent());
  await local('linearity', 'left', '.side-controls');
  await local('evaluate', 'right');
  await local('evaluate', 'left.0');
  await pick('left.1');
  await local('substitute', 'left.1.2', '.children');
  await pick('left.2');
  await local('substitute', 'left.2.1', '.children');
  await local('scalar', 'left.3');
  await pick('left.3');
  await local('evaluate', 'left.3.1', '.children');
  await global('add', 's-2');
  await local('simplify', 'left', '.side-controls');
  await global('divide', 's^2+4');
  await local('simplify', 'left', '.side-controls');
  await local('center-numerator', 'right');
  await press('inverse');
  await local('linearity', 'right');
  async function identifyWave(wave) {
    await page.locator('dialog [name=wave]').selectOption(wave);
    await page.locator('dialog [name=rate]').fill('0');
    await page.locator('dialog [name=frequency]').fill('2');
    await page.locator('dialog [name=amplitude]').fill('1');
    await submit();
  }
  await local('identify', 'right.0');
  await identifyWave('cos');
  await pick('right.1');
  await local('identify', 'right.1.1', '.children');
  await identifyWave('sin');
  await press('validate');
  await page.getByRole('heading', { name: 'Solution vérifiée' }).waitFor();
  await press('verification');
  assert.match(await page.locator('dialog').textContent(), /y″/);
  await page.getByRole('button', { name: 'Fermer' }).tap();

  await page.goto(url + '#SO08');
  await page.getByRole('heading', { name: 'Résonance trigonométrique', exact: true }).waitFor();
  await action('direct').press('Enter');
  await local('linearity', 'left', '.side-controls');
  await local('evaluate', 'right');
  await local('evaluate', 'left.0');
  await pick('left.1');
  await local('substitute', 'left.1.2', '.children');
  await pick('left.2');
  await local('substitute', 'left.2.1', '.children');
  await local('scalar', 'left.3');
  await pick('left.3');
  await local('evaluate', 'left.3.1', '.children');
  await global('divide', 's^2+4');
  await local('simplify', 'left', '.side-controls');
  await local('simplify', 'right', '.side-controls');
  await local('complete-square', 'right', '.side-controls');
  await press('inverse');
  await local('identify', 'right', '.side-controls');
  await page.locator('dialog [name=wave]').selectOption('sin');
  await page.locator('dialog [name=rate]').fill('0');
  await page.locator('dialog [name=frequency]').fill('2');
  await page.locator('dialog [name=amplitude]').fill('1/4');
  await page.locator('dialog [name=degree]').fill('0');
  await submit();
  assert.match(await page.locator('dialog [role=alert]').innerText(), /degré/);
  await page.locator('dialog [name=degree]').fill('1');
  await submit();
  await press('validate');
  await page.getByRole('heading', { name: 'Solution vérifiée' }).waitFor();

  await page.goto(url + '#BAP');
  await page.getByRole('heading', { name: 'Commutation dans un circuit RLC', exact: true }).waitFor();
  await page.locator('#settings').press('Enter');
  await page.locator('#variable').selectOption('p');
  await page.getByRole('button', { name: 'Fermer' }).tap();
  await action('direct').press('Enter');
  await local('linearity', 'left', '.side-controls');
  await local('evaluate', 'left.0');
  const arena = page.locator('.arena .play-equation');
  const condition = path => arena.locator(`[data-grip="${path}"]`);
  const substitute = page.locator('.context > .context-buttons [data-value="substitute"]');
  await condition('left.1.2').tap();
  await condition('left.1.2').and(arena.locator('.grip-selected')).waitFor();
  await substitute.tap();
  assert.equal(await arena.locator('.math-token[data-value="left.1"]').textContent(), 'p');
  const pBaselineGap = () => arena.evaluate(board => {
    const rect = path => board.querySelector(`.math-token[data-value="${path}"] mi`).getBoundingClientRect();
    return Math.abs(rect('left.0').bottom - rect('left.1').bottom);
  });
  const narrowGap = await pBaselineGap();
  assert.ok(narrowGap <= 1, `Le p isolé est décalé de ${narrowGap}px à 360px.`);
  await page.setViewportSize({ width: 980, height: 800 });
  const wideGap = await pBaselineGap();
  assert.ok(wideGap <= 1, `Le p isolé est décalé de ${wideGap}px à 980px.`);
  const slopeSign = arena.locator('[data-term-sign="left.2"]');
  const inactiveSignColor = await slopeSign.evaluate(sign => getComputedStyle(sign).color);
  await condition('left.2.1').click();
  await condition('left.2.1').and(arena.locator('.grip-selected')).waitFor();
  assert.equal(await slopeSign.evaluate(sign => getComputedStyle(sign).color), inactiveSignColor);
  await substitute.tap();
  assert.match(await arena.locator('.math-token[data-value="left.2"]').textContent(), /−1/);
  await press('undo');
  await page.setViewportSize({ width: 360, height: 800 });
  await slopeSign.tap();
  await arena.locator('.math-token.selected[data-value="left.2"]').waitFor();
  assert.notEqual(await slopeSign.evaluate(sign => getComputedStyle(sign).color), inactiveSignColor);
  await substitute.tap();
  const slopeAction = await page.evaluate(() => JSON.parse(localStorage.getItem('laplace-breaker-v1')).sessions.BAP.actions.at(-1));
  assert.deepEqual(slopeAction, { kind: 'substitute', paths: ['left.2.1'] });
  await page.locator('#settings').press('Enter');
  await page.locator('#variable').selectOption('s');
  await page.getByRole('button', { name: 'Fermer' }).tap();

  await page.goto(url + '#FO01');
  await page.getByRole('heading', { name: 'Retour au calme', exact: true }).waitFor();
  await page.locator('#settings').press('Enter');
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
  await page.goto(url + '#campaign');
  await page.getByRole('heading', { name: 'Les oscillations', exact: true }).waitFor();
  assert.equal(await page.locator('.campaign-section').count(), 6);
  assert.equal(await page.locator('.boss-card').count(), 6);
  assert.equal(await page.locator('[data-action="level"][data-value="FO04"].level-card .stars').getAttribute('aria-label'), '3 sur 3 étoiles');
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  assert.ok(overflow <= 0, `La campagne déborde de ${overflow} px.`);
  await page.locator('.boss-card[data-value="BFA"]').tap();
  await page.getByRole('heading', { name: 'Excitation et régime libre', exact: true }).waitFor();
  await page.goto(url + '#FO09');
  await page.getByRole('heading', { name: 'Une commande différée', exact: true }).waitFor();
  assert.match(await page.locator('#problem p').textContent(), /U\(t−1\)/);
  await page.locator('#settings').press('Enter');
  await page.locator('#playmode').selectOption('autonomous');
  await page.locator('#causal').uncheck();
  await page.getByRole('button', { name: 'Fermer' }).tap();
  assert.match(await page.locator('#problem p').textContent(), /U\(t−1\)/);
  await action('direct').press('Enter');
  await local('linearity', 'left', '.side-controls');
  await local('evaluate', 'left.0');
  await pick('left.1');
  await local('substitute', 'left.1.1', '.children');
  await local('scalar', 'left.2');
  await pick('left.2');
  await local('evaluate', 'left.2.1', '.children');
  await local('scalar', 'right', '.side-controls');
  await pick('right');
  await local('evaluate', 'right.1', '.children');
  await global('divide', 's+2');
  await local('simplify', 'left', '.side-controls');
  await local('simplify', 'right', '.side-controls');
  await press('inverse');
  await gesture(page.locator('.arena [data-delay-grip="right.0"]'), p => ({ x: p.x, y: p.y - 80 }), true, async () => {
    assert.equal(await page.locator('.laplace-ghost').textContent(), 'e−s');
    assert.doesNotMatch(await page.locator('.drag-preview').textContent(), /e−s/);
  });
  assert.match(await page.locator('.arena .side').last().textContent(), /U\(t−1\)/);
  assert.match(await page.locator('.feedback').textContent(), /retard dans le temps/);
  const prepareDelayed = (id, leading) => page.evaluate(async ({ id, leading }) => {
    const { findLevel } = await import(new URL('app/content.js', location.href).href);
    const { at, children } = await import(new URL('app/expression.js', location.href).href);
    const { fresh, load, persist, remember, stateOf } = await import(new URL('app/save.js', location.href).href);
    const level = findLevel(id);
    const session = fresh();
    const run = action => remember(level, session, action);
    const local = (kind, path) => run({ kind, paths: [path] });
    function find(node, path, kind) {
      return node.kind === kind ? path : children(node).map((child, i) => find(child, path + '.' + i, kind)).find(Boolean);
    }
    function next(kind) {
      const { equation } = stateOf(level, session);
      return find(equation.left, 'left', kind) ?? find(equation.right, 'right', kind);
    }
    run({ kind: 'direct' });
    for (let path; (path = next('L'));) {
      const { child } = at(stateOf(level, session).equation, path);
      local(child.kind === 'sum' ? 'linearity' : child.kind === 'product' ? 'scalar' : 'evaluate', path);
    }
    for (let path; (path = next('initial') ?? next('initialSlope'));) local('substitute', path);
    if (id === 'BAP') run({ kind: 'add', input: 's+1', variable: 's' });
    run({ kind: 'divide', input: leading, variable: 's' });
    local('simplify', 'left');
    local('simplify', 'right');
    run({ kind: 'inverse' });
    let delayedPath;
    if (id === 'BAP') {
      local('linearity', 'right');
      const { right } = stateOf(level, session).equation;
      const index = children(right).findIndex(term => term.kind === 'I' && term.child.kind === 'delayS');
      delayedPath = 'right.' + index;
      run({ kind: 'split', paths: [delayedPath + '.0.0'], values: ['1', '-1', '-2'] });
    }
    const { data } = load();
    data.sessions[id] = session;
    if (!persist(data)) throw Error('Impossible de préparer la partie de test ' + id + '.');
    return delayedPath;
  }, { id, leading });
  await page.goto(url + '#BDL');
  await page.getByRole('heading', { name: 'Une commande qui s’arrête', exact: true }).waitFor();
  await prepareDelayed('BDL', 's+2');
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.locator('.game[data-domain="inverse"]').waitFor();
  const inverseMinus = page.locator('.arena [data-sum-grip="right.0.1"]');
  assert.equal(await inverseMinus.textContent(), '−');
  await inverseMinus.scrollIntoViewIfNeeded();
  const minusBox = await inverseMinus.boundingBox();
  assert.ok(minusBox);
  await gesture(inverseMinus, p => ({ x: p.x, y: p.y - 26 }), true, async () => {
    assert.equal(await page.locator('.laplace-ghost').textContent(), '−');
    assert.equal(await inverseMinus.isVisible(), false);
  }, { x: Math.ceil(minusBox.width / 2) + 6, y: Math.ceil(minusBox.height / 2) + 4 });
  assert.match(await page.locator('.feedback').textContent(), /scinde la transformée/);
  const inversePieces = page.locator('.arena .side').last();
  assert.equal(await inversePieces.locator('[data-operator-grip]').count(), 2);
  assert.equal(await inversePieces.locator('[data-term-sign="right.1"]').textContent(), '−');

  await page.goto(url + '#BAP');
  await page.getByRole('heading', { name: 'Commutation dans un circuit RLC', exact: true }).waitFor();
  const delayPath = await prepareDelayed('BAP', 's^2+2s+2');
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.locator('.game[data-domain="inverse"]').waitFor();
  await pick(delayPath);
  await local('expand', delayPath + '.0', '.children');
  assert.match(await page.locator('.feedback').textContent(), /On distribue/);
  const expanded = page.locator(`.arena [data-sum-grip="${delayPath}.0.1"]`);
  await expanded.waitFor();
  await local('linearity', delayPath);
  assert.equal(await page.locator('.arena [data-delay-grip]').count(), 2);
  const quadraticDelay = await page.locator('.arena [data-delay-grip]').nth(1).getAttribute('data-delay-grip');
  assert.ok(quadraticDelay?.endsWith('.0'));
  const delayedQuadratic = quadraticDelay.slice(0, -2);
  await local('translate', delayedQuadratic);
  await pick(delayedQuadratic);
  await pick(delayedQuadratic + '.0', '.children');
  const quadraticFraction = delayedQuadratic + '.0.0';
  await pick(quadraticFraction, '.children');
  const center = page.locator('.context > .context-buttons [data-value="center-numerator"]');
  await pick(quadraticFraction + '.1', '.children');
  assert.equal(await center.count(), 0);
  await pick(quadraticFraction, '.children');
  await pick(quadraticFraction + '.0', '.children');
  await center.tap();
  const splitNumerator = page.locator(`.arena [data-grip="${quadraticFraction}"]`);
  assert.equal(await splitNumerator.locator('mfrac').count(), 2);
  assert.match(await splitNumerator.textContent(), /s\+1/);

  // This generated exercise starts with y(0)=4, so substituting creates a signed number.
  await page.goto(url + '#G1-C-3y');
  await page.locator('.game[data-domain="time"]').waitFor();
  await action('direct').press('Enter');
  await local('linearity', 'left', '.side-controls');
  await local('evaluate', 'right');
  await local('evaluate', 'left.0');
  await pick('left.1');
  await local('substitute', 'left.1.1', '.children');
  await local('evaluate', 'left.2');
  const yParenthesis = page.locator('.arena .short-paren').first();
  assert.equal(await yParenthesis.getAttribute('stretchy'), 'false');
  assert.ok(await yParenthesis.evaluate(node =>
    parseFloat(getComputedStyle(node).fontSize) < parseFloat(getComputedStyle(node.nextElementSibling).fontSize)));
  for (const point of ['[data-term-sign="left.1"]', '[data-grip="left.1.1"]']) {
    const source = page.locator('.arena ' + point);
    await source.scrollIntoViewIfNeeded();
    const equal = await page.locator('.arena .equal').boundingBox();
    assert.ok(equal);
    await gesture(source,
      p => ({ x: Math.round(equal.x + equal.width + 26), y: p.y }), true, async () => {
        assert.equal(await page.locator('.laplace-ghost').textContent(), '−4');
        assert.equal(await page.locator('.drag-preview').textContent(), 'sY(s)+Y(s)');
      });
    assert.match(await page.locator('.arena .side').first().textContent(), /sY\(s\)\+Y\(s\)$/);
    assert.equal(await page.locator('.arena .side').last().textContent(), '1s+4');
    const savedAction = await page.evaluate(() => JSON.parse(localStorage.getItem('laplace-breaker-v1')).sessions['G1-C-3y'].actions.at(-1));
    assert.deepEqual(savedAction, { kind: 'move', paths: ['left.1'] });
    await press('undo');
  }
  await page.goto(url + '#campaign');
  await page.getByRole('link', { name: 'Calculer des transformées' }).tap();
  await page.getByRole('heading', { name: 'Calculer des transformées' }).waitFor();
  assert.equal(await page.locator('.training-formulas li').count(), 12);
  const answer = page.locator('.training-grid [name=answer]');
  const check = () => page.locator('.training-grid form button[type=submit]').tap();
  await answer.fill('1/s');
  await check();
  assert.match(await page.locator('.training-grid [role=status]').innerText(), /coefficient/);
  await answer.fill('3/s');
  await check();
  await page.getByText('Expression vérifiée.', { exact: false }).waitFor();
  await page.getByRole('button', { name: 'Transformée inverse', exact: true }).tap();
  await page.locator('[data-action="transform-index"][data-value="4"]').tap();
  await answer.fill('t*exp(-2t)');
  await check();
  await page.getByText('Expression vérifiée.', { exact: false }).waitFor();
  await page.reload({ waitUntil: 'domcontentloaded' });
  assert.match(await page.locator('[data-action="transform-index"][data-value="0"]').getAttribute('aria-label'), /vérifié/);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  await page.locator('[data-action="transform-index"][data-value="3"]').tap();
  await page.getByRole('button', { name: 'Calculer par étapes', exact: true }).tap();
  await page.getByRole('button', { name: 'Scinder la somme', exact: true }).tap();
  assert.equal(await page.locator('.transform-blocks button').count(), 2);
  await page.locator('[data-action=workshop-select][data-value="left.1.1"]').tap();
  await page.getByRole('button', { name: 'Sortir le coefficient', exact: true }).tap();
  const verifyBlock = () => page.getByRole('button', { name: 'Vérifier le bloc', exact: true }).tap();
  await answer.fill('3/s');
  await verifyBlock();
  await answer.fill('1/s');
  await verifyBlock();
  assert.match(await page.locator('.training-grid [role=status]').innerText(), /formulaire/);
  await answer.fill('1/s^2');
  await verifyBlock();
  await page.getByText('Calcul terminé.', { exact: false }).waitFor();
  await page.getByRole('button', { name: 'Annuler la dernière étape', exact: true }).tap();
  assert.equal(await page.locator('.transform-blocks button').count(), 1);
  await page.locator('[data-action="transform-index"][data-value="12"]').tap();
  await page.getByRole('button', { name: 'Calculer par étapes', exact: true }).tap();
  await page.getByRole('button', { name: 'Appliquer la translation', exact: true }).tap();
  await answer.fill('1/s^2');
  await verifyBlock();
  await page.getByText('Calcul terminé.', { exact: false }).waitFor();
  await page.getByRole('button', { name: 'Transformée inverse', exact: true }).tap();
  await page.locator('[data-action="transform-index"][data-value="14"]').tap();
  await page.getByRole('button', { name: 'Calculer par étapes', exact: true }).tap();
  await page.getByRole('button', { name: 'Décomposer en éléments simples', exact: true }).tap();
  await page.locator('dialog [data-work=alternative]').tap();
  await page.locator('dialog [name=a]').fill('2');
  await page.locator('dialog [name=b]').fill('1');
  await submit();
  assert.match(await page.locator('dialog [role=alert]').innerText(), /ne redonnent pas/);
  await page.locator('dialog [name=a]').fill('1');
  await submit();
  await page.getByRole('button', { name: 'Scinder la somme', exact: true }).tap();
  await answer.fill('exp(-t)');
  await verifyBlock();
  await answer.fill('exp(-2t)');
  await verifyBlock();
  await page.getByText('Calcul terminé.', { exact: false }).waitFor();

  await page.locator('[data-action="transform-index"][data-value="17"]').tap();
  await answer.fill('t*sin(3t)');
  await check();
  await page.getByText('Expression vérifiée.', { exact: false }).waitFor();

  await page.goto(url + '#AP01');
  await page.getByRole('heading', { name: 'Circuit RC sous rampe', exact: true }).waitFor();
  assert.match(await page.locator('#problem p').first().innerText(), /condensateur/);
  assert.deepEqual(errors, []);
  console.log('FO04, FO07, SO03 et SO08, académie, laboratoire, mode expert, installation et reprise hors ligne à 360 px');
} finally {
  await browser.close();
}
