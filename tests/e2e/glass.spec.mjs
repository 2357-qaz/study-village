// The real WebGL2 renderer on SwiftShader, plus the CSS-only paths on the same UI.
import {test, expect} from '@playwright/test';
import {prefs, dock, collectErrors} from './helpers.mjs';

test('the glass follows selection, including rebuilt time choices', async ({page}) => {
  const errors = collectErrors(page);
  await prefs(page);
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('data-glass', 'webgl');
  const bar = page.locator('.screen-dock');
  await expect(bar.locator(':scope > canvas[data-glass-canvas]')).toHaveCount(1);
  await expect(bar.locator('[data-dock=village] [data-glass-highlight]')).toHaveCount(1);
  await dock(page, 'focus');
  await expect(bar.locator('[data-dock=focus] [data-glass-highlight]')).toHaveCount(1);
  await expect(page.locator('#start-button')).toHaveAttribute('data-glass-ready', '');
  await page.locator('[data-minutes="45"]').click();
  await expect(page.locator('#timer-display')).toHaveText('45:00');
  await expect(page.locator('[data-minutes="45"] [data-glass-highlight]')).toHaveCount(1);
  await page.locator('#rest-tab').click();
  await expect(page.locator('#rest-tab [data-glass-highlight]')).toHaveCount(1);
  await expect(page.locator('[data-minutes="5"] [data-glass-highlight]')).toHaveCount(1);
  await page.locator('#rest-tab').press('ArrowLeft');
  await expect(page.locator('#study-tab')).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('#durations [data-glass-highlight]')).toHaveCount(1);
  await expect(page.locator('.duration-rail > canvas')).toHaveCount(1);
  await expect(page.locator('#timer-display')).toHaveText('25:00');

  // Drag the real lens, releasing over the last segment. There should be no second click.
  const first = await page.locator('[data-minutes="25"]').boundingBox();
  const last = await page.locator('[data-minutes="60"]').boundingBox();
  await page.mouse.move(first.x + first.width / 2, first.y + first.height / 2);
  await page.mouse.down();
  await page.mouse.move(last.x + last.width / 2, last.y + last.height / 2, {steps: 6});
  await page.mouse.up();
  await expect(page.locator('#timer-display')).toHaveText('60:00');
  await expect(page.locator('[data-minutes="60"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.duration-rail')).not.toHaveAttribute('data-glass-moving', '');
  expect(errors()).toEqual([]);
});

test('reduced motion keeps tap navigation and a compact, unobstructed plan', async ({page}) => {
  const errors = collectErrors(page);
  await prefs(page, {planDraft: ['复习', '做题', '整理笔记']});
  await page.emulateMedia({reducedMotion: 'reduce'});
  await page.setViewportSize({width: 320, height: 568});
  await page.goto('/#focus');
  await expect(page.locator('html')).toHaveAttribute('data-glass', 'reduced');
  await expect(page.locator('[data-glass-canvas]')).toHaveCount(0);
  await expect(page.locator('#plan-draft li')).toHaveCount(3);
  const dockBox = await page.locator('.screen-dock').boundingBox();
  const panel = await page.locator('.room-dock').boundingBox();
  expect(panel.y).toBeGreaterThan(120);
  expect(panel.y + panel.height).toBeLessThan(dockBox.y);
  await page.locator('[data-minutes="45"]').click();
  await expect(page.locator('#timer-display')).toHaveText('45:00');
  await dock(page, 'village');
  await expect(page.locator('[data-dock=village]')).toHaveAttribute('aria-current', 'page');
  expect(errors()).toEqual([]);
});
