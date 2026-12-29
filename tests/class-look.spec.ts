// @ts-nocheck
// Pictures only, never part of the branch: plays every class game and keeps screens.
import { test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { startNewGame } from './helpers';

test.use({ viewport: { width: 1280, height: 720 } });
test.describe.configure({ retries: 0 });
/* eslint-disable */
// @ts-nocheck
let page: any;
const prefix = 'g';
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const shot = async (n: string) => { await page.screenshot({ path: `.superpowers/shots/${n}.jpg`, type: 'jpeg', quality: 70 }); };
const state = () => page.evaluate(() => (document.querySelector('[data-testid=minigame-hud]')?.getAttribute('data-state') ?? '').split('|'));
const goTo = async (t) => { await page.getByLabel('Task target').fill(t); await page.getByRole('button', { name: 'Go', exact: true }).click(); await page.evaluate(() => document.activeElement?.blur()); await sleep(900); };
const open = async (id: any, mode: any, card = true) => {
  await page.keyboard.press('KeyP');
  const phone = page.getByRole('dialog', { name: 'Phone' });
  await phone.getByRole('tab', { name: 'Games' }).click(); await sleep(300);
  await phone.getByTestId(`play-${id}-${mode}`).click();
  if (card) {
    await page.getByTestId('start-card').waitFor({ timeout: 30000 }); await sleep(900); await shot(`${id}-0card`);
    for (let i = 0; i < 6 && (await page.getByTestId('start-card').isVisible()); i += 1) { await page.keyboard.press('KeyE'); await sleep(1500); }
  }
  for (let i = 0; i < 60 && !(await state())[0]; i += 1) await sleep(500);
  await sleep(700);
};
const quit = async () => {
  for (let i = 0; i < 3; i += 1) {
    if (await page.getByTestId('esc-leave').count()) { await page.getByTestId('esc-leave').click(); break; }
    await page.keyboard.press('Escape'); await sleep(700);
    if (!(await page.getByTestId('minigame-hud').isVisible())) break;
  }
  const close = page.getByTestId('mg-result').getByRole('button', { name: 'Close' });
  if (await close.count()) await close.click().catch(() => {});
  await sleep(600);
};
const until = async (f, ms = 60000) => { const end = Date.now() + ms; while (Date.now() < end) { const s = await state(); if (f(s)) return s; await sleep(250); } return state(); };
const PLAY = {
  async paperthrow() {
    await goTo('space:C-1-CS1'); await open('paperthrow', 'round'); await shot('pt-1intro');
    await page.keyboard.press('Space'); await sleep(2500); await shot('pt-2play');
    await page.keyboard.down('Space'); await sleep(500); await shot('pt-3power'); await page.keyboard.up('Space'); await sleep(350); await shot('pt-4fly'); await sleep(900); await shot('pt-5hit');
    for (let k = 0; k < 14; k += 1) { const s = await until((s) => s[2] === 'write' || s[0] === 'end' || !s[0], 9000); if (s[0] !== 'play') break; await page.keyboard.down('Space'); await sleep(250 + (k % 3) * 150); await page.keyboard.up('Space'); await sleep(1100); if (k === 3) await shot('pt-6mid'); }
    await until((s) => s[0] === 'end' || !s[0], 90000); await sleep(1800); await shot('pt-7end');
  },
  async quiz() {
    await goTo('space:C-1-CS1'); await open('quiz', 'surprise'); await shot('qz-1');
    await sleep(3000); await shot('qz-2');
    let n = 0;
    for (let k = 0; k < 90; k += 1) { const [phase, , at, done, answer, , here] = await state(); if (!phase) break;
      if (phase === 'write' && done !== '10') { if (n === 0) { await shot('qz-3write'); await page.keyboard.down('KeyA'); await sleep(2200); await shot('qz-4ask'); await page.keyboard.up('KeyA'); await page.keyboard.down('KeyW'); await sleep(1500); await shot('qz-5up'); await page.keyboard.up('KeyW'); }
        await page.keyboard.press(`Digit${(n % 4 === 3 ? (Number(answer) + 1) % 4 : Number(answer)) + 1}`); n += 1; await sleep(1500); if (n === 4) await shot('qz-6'); }
      else if (phase === 'mark') { await sleep(2500); await shot('qz-7mark'); await until((s) => s[0] !== 'mark', 30000); }
      else if (phase === 'end') break;
      else if (phase !== 'deal' || here === 'here') await page.keyboard.press('KeyE');
      await sleep(600); }
    await sleep(1500); await shot('qz-8end');
  },
  async presentation() {
    await goTo('space:C-1-CS1'); await open('presentation', 'talk'); await shot('pr-1');
    let held = ''; const hold = async (k) => { if (held === k) return; if (held) await page.keyboard.up(held); if (k) await page.keyboard.down(k); held = k; };
    const seen = {};
    for (let i = 0; i < 260; i += 1) { const [phase, , right] = await state(); if (!phase) break;
      seen[phase] = (seen[phase] ?? 0) + 1; if (seen[phase] === 3) await shot(`pr-2-${phase}`);
      if (phase === 'end') break; if (phase === 'intro' || phase === 'report') await page.keyboard.press('Space');
      await hold(phase === 'walk' ? 'KeyW' : phase === 'front' ? 'Space' : '');
      if (phase === 'sleeper') await page.keyboard.press('KeyC');
      if (phase === 'choose' || phase === 'question') { if (seen[phase] > 5) await page.keyboard.press(`Digit${right}`); }
      await sleep(350); }
    await hold(''); await sleep(1800); await shot('pr-3end');
  },
  async attendance() {
    await goTo('space:C-1-CS1'); for (let i = 0; i < 60 && (await page.getByTestId('npc-status').textContent()) !== 'ready'; i += 1) await sleep(1000);
    await open('attendance', 'arrows'); await shot('at-1');
    await page.keyboard.press('Space'); await sleep(2500); await shot('at-2');
    await page.keyboard.down('KeyW'); await page.keyboard.down('ShiftLeft'); await sleep(5000); await shot('at-3run'); await sleep(6000); await shot('at-4run');
    await until((s) => ['in', 'said', 'end'].includes(s[0]), 90000); await page.keyboard.up('ShiftLeft'); await page.keyboard.up('KeyW'); await shot('at-5door'); await page.keyboard.press('Space');
    await until((s) => s[0] === 'end' || !s[0], 40000); await sleep(1800); await shot('at-6end');
  },
  async chairush() {
    await goTo('space:F-G-CAFE'); await open('chairush', 'friday'); await shot('ch-1');
    await page.keyboard.press('Digit1'); await sleep(1500); await shot('ch-2');
    for (const k of ['KeyQ', 'KeyW', 'KeyE', 'KeyR']) { await page.keyboard.press(k); await sleep(500); }
    await shot('ch-3'); await sleep(8000); await shot('ch-4'); await page.keyboard.press('KeyR'); await sleep(3000); await shot('ch-5');
    for (let k = 0; k < 5; k += 1) { await page.keyboard.press(`Digit${k + 1}`); await sleep(600); } await shot('ch-6'); await sleep(20000); await shot('ch-7');
  },
  async labdebug() {
    await goTo('space:A-G-CSLAB1'); await open('labdebug', 'lab'); await shot('lb-1');
    await page.keyboard.press('KeyE'); await sleep(2500); await shot('lb-2');
    for (let k = 0, n = 0; k < 80; k += 1) { const [phase, index, line, right] = await state(); if (!phase) break;
      if (phase === 'find') { if (n === 0) await shot('lb-3find'); await page.keyboard.press(`Digit${line}`); n += 1; }
      else if (phase === 'fix') { if (n === 1) await shot('lb-4fix'); await page.keyboard.press(`Digit${index === '1' ? (Number(right) % 3) + 1 : right}`); await sleep(1600); await page.keyboard.press('KeyR'); await sleep(900); await shot(index === '1' ? 'lb-5burn' : 'lb-6run'); }
      else if (phase === 'end') break; await sleep(700); }
    await sleep(1800); await shot('lb-7end');
  },
  async bookhunt() {
    await goTo('space:E-G-LIBRARY'); await open('bookhunt', 'timed', false); await shot('bk-0');
    if (await page.getByTestId('start-card').count()) { await page.keyboard.press('KeyE'); await sleep(2500); }
    await sleep(2000); await shot('bk-1');
    for (let i = 0; i < 4; i += 1) { const shelf = /shelf (\w+)\)/.exec((await page.getByTestId('mg-status').textContent().catch(() => '')) ?? '')?.[1]; if (!shelf) break; await goTo(`shelf:${shelf}`); if (i === 0) await shot('bk-2shelf'); await page.keyboard.press('KeyE'); await sleep(700); if (i === 0) await shot('bk-3found'); }
    await sleep(1800); await shot('bk-4end');
  },
};

for (const g of ['paperthrow', 'quiz', 'presentation', 'attendance', 'chairush', 'labdebug', 'bookhunt'])
  test(`look ${g}`, async ({ page: p }) => {
    test.setTimeout(360_000);
    page = p;
    await page.routeWebSocket(/.*/, () => {});
    page.on('pageerror', (e: any) => console.log('pageerror', String(e).slice(0, 300)));
    await startNewGame(page, { graphics: 'medium' });
    await page.getByRole('checkbox', { name: 'Labels' }).uncheck().catch(() => {});
    await page.addStyleTag({ content: '.dev-overlay{opacity:0}' });
    try { await PLAY[g](); } catch (e) { console.log(g, String(e).slice(0, 500)); await shot(`${g}-err`); }
    throw new Error('pictures only');
  });
