// Issue #6「首頁改成清爽現代風」的驗收測試，編號依 Issue 驗收條件的順序
const { test, expect } = require('@playwright/test');
const { inputOf, addButtonOf, itemsOf, textsOf, emptyOf, deleteButtonOf, add } = require('./helpers');

const NOW = new Date('2026-12-27T10:00:00+08:00');
const cheerOf = (page) => page.getByText('從一件小事開始');
const pictureOf = (page) => page.locator('#empty svg');

test.use({ timezoneId: 'Asia/Taipei', colorScheme: 'light' });

let externalRequests;

test.beforeEach(async ({ context, page, baseURL }) => {
  externalRequests = [];
  await context.route((url) => url.origin !== new URL(baseURL).origin, (route) => {
    externalRequests.push(route.request().url());
    return route.abort();
  });
  await page.addInitScript(installProbe);
});

// 在頁面內執行：量測顏色與動畫的工具
function installProbe() {
  const parse = (color) => {
    const [r, g, b, a = 1] = color.match(/[\d.]+/g).map(Number);
    if (!color.startsWith('rgb') || (a !== 0 && a !== 1)) throw new Error(`測試不支援的顏色：${color}`);
    return { rgb: [r, g, b], a };
  };
  const luminance = (rgb) => {
    const [r, g, b] = rgb.map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const contrast = (a, b) => {
    const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
  };
  // 往外找第一個有底色的元素，就是眼睛看到的背景
  const surface = (el) => {
    while (el && parse(getComputedStyle(el).backgroundColor).a === 0) el = el.parentElement;
    return el;
  };
  const background = (el) => parse(getComputedStyle(surface(el)).backgroundColor).rgb;
  const color = (el, prop = 'color') => parse(getComputedStyle(el)[prop]).rgb;

  // 把動畫停在開頭、中間、結尾，讀出當下的透明度，不受機器快慢影響
  const sampleFade = (li) => {
    const animations = li.getAnimations({ subtree: true });
    if (!animations.length) return null;
    const duration = Math.max(...animations.map((a) => a.effect.getComputedTiming().endTime));
    animations.forEach((a) => a.pause());
    const at = (time) => {
      animations.forEach((a) => { a.currentTime = time; });
      return Number(getComputedStyle(li).opacity);
    };
    const result = { duration, start: at(0), middle: at(duration / 2), end: at(duration - 0.01) };
    animations.forEach((a) => a.finish());
    return result;
  };

  // 記下所有播放過的動畫，包含已經播完的
  const played = [];
  for (const type of ['animationstart', 'transitionrun']) {
    document.addEventListener(type, (event) => {
      const li = event.target.closest('li');
      if (li) played.push(li.textContent.trim());
    }, true);
  }
  window.probe = { contrast, luminance, surface, background, color, sampleFade, played };
}

// 停住頁面的計時器，讓「淡出途中」可以停留到測試做完操作為止
async function openWithPausedClock(page, texts = []) {
  await page.clock.install({ time: NOW });
  await page.goto('./');
  await page.clock.pauseAt(new Date(NOW.getTime() + 60_000));
  for (const text of texts) await add(page, text);
  await page.clock.runFor(5000);
  await expect(textsOf(page)).toHaveText(texts);
}

// 所有淡出都結束後，畫面只剩指定項目，沒有透明或不能操作的殘留，重新整理後也一樣
async function expectSettled(page, texts) {
  await page.clock.runFor(5000);
  await expect(itemsOf(page)).toHaveCount(texts.length);
  await expect(textsOf(page)).toHaveText(texts);
  await expect(page.locator('li, li *').and(page.locator('[inert]'))).toHaveCount(0);
  for (const item of await page.locator('li').all()) await expect(item).toHaveCSS('opacity', '1');
  await expect(emptyOf(page)).toBeVisible({ visible: texts.length === 0 });
  await page.reload();
  await expect(textsOf(page)).toHaveText(texts);
  await expect(emptyOf(page)).toBeVisible({ visible: texts.length === 0 });
}

const surfacesOf = (page) => page.evaluate(() => {
  const describe = (el) => {
    const card = probe.surface(el);
    const style = getComputedStyle(card);
    return {
      isPage: card === document.body || card === document.documentElement,
      rgb: probe.background(card),
      luminance: probe.luminance(probe.background(card)),
      radius: parseFloat(style.borderTopLeftRadius),
      contrast: probe.contrast(probe.background(card), probe.background(document.body)),
    };
  };
  return {
    page: { rgb: probe.background(document.body), luminance: probe.luminance(probe.background(document.body)) },
    cards: [describe(document.querySelector('form')), describe(document.querySelector('ul'))],
  };
});

test('#6 條件1：淺色模式是淺灰底，輸入區與清單在白色圓角卡片裡', async ({ page }) => {
  await page.goto('./');
  await add(page, '買牛奶');
  const surfaces = await surfacesOf(page);
  const [min, max] = [Math.min(...surfaces.page.rgb), Math.max(...surfaces.page.rgb)];
  expect(min, '底色要夠淺').toBeGreaterThanOrEqual(220);
  expect(max, '底色不是白色').toBeLessThan(250);
  expect(max - min, '底色接近灰色').toBeLessThanOrEqual(10);
  for (const card of surfaces.cards) {
    expect(card.isPage).toBe(false);
    expect(card.rgb).toEqual([255, 255, 255]);
    expect(card.radius).toBeGreaterThanOrEqual(4);
    expect(card.contrast).toBeGreaterThan(1.1);
  }
});

test.describe('#6 條件2：今天的日期與星期', () => {
  test('顯示在標題旁，格式為「12月27日 星期日」', async ({ page }) => {
    await page.clock.setFixedTime(NOW);
    await page.goto('./');
    const date = page.getByText('12月27日 星期日', { exact: true });
    await expect(date).toBeVisible();
    const title = await page.getByRole('heading', { name: '待辦清單' }).boundingBox();
    const box = await date.boundingBox();
    expect(box.x).toBeGreaterThanOrEqual(title.x + title.width);
    expect(box.y).toBeLessThan(title.y + title.height);
    expect(box.y + box.height).toBeGreaterThan(title.y);
  });

  test('一週七天與跨年都正確', async ({ page }) => {
    const days = [
      ['2026-12-28', '12月28日 星期一'], ['2026-12-29', '12月29日 星期二'], ['2026-12-30', '12月30日 星期三'],
      ['2026-12-31', '12月31日 星期四'], ['2027-01-01', '1月1日 星期五'], ['2027-01-02', '1月2日 星期六'],
      ['2027-01-03', '1月3日 星期日'],
    ];
    for (const [day, text] of days) {
      await page.clock.setFixedTime(new Date(`${day}T12:00:00+08:00`));
      await page.goto('./');
      await expect(page.getByText(text, { exact: true })).toBeVisible();
    }
  });

  // 同一個時刻，不同時區的裝置日期不同
  for (const [timezoneId, text] of [['Asia/Taipei', '12月27日 星期日'], ['America/Los_Angeles', '12月26日 星期六']]) {
    test.describe(timezoneId, () => {
      test.use({ timezoneId });
      test(`以裝置時區為準：${timezoneId}`, async ({ page }) => {
        await page.clock.setFixedTime(new Date('2026-12-26T16:30:00Z'));
        await page.goto('./');
        await expect(page.getByText(text, { exact: true })).toBeVisible();
      });
    });
  }

  test('頁面開著跨過午夜會換成新的日期', async ({ page }) => {
    await page.clock.install({ time: new Date('2026-12-27T23:58:00+08:00') });
    await page.goto('./');
    await expect(page.getByText('12月27日 星期日', { exact: true })).toBeVisible();
    await page.clock.runFor(5 * 60_000);
    await expect(page.getByText('12月28日 星期一', { exact: true })).toBeVisible();
  });
});

for (const colorScheme of ['light', 'dark']) {
  test(`#6 條件3：刪除按鈕是低調圖示，滑鼠或鍵盤選到時變明顯（${colorScheme}）`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await page.goto('./');
    await add(page, '買牛奶');
    const button = deleteButtonOf(page, '買牛奶');
    await expect(button).toHaveText('');
    await expect(button.locator('svg')).toBeVisible();
    await expect(page.getByText('刪除')).toHaveCount(0);

    // fill：按鈕底色和卡片的對比；icon：圖示和按鈕底色的對比
    const look = () => button.evaluate((el) => ({
      fill: probe.contrast(probe.background(el), probe.background(el.closest('li'))),
      icon: probe.contrast(probe.color(el.querySelector('svg'), 'stroke'), probe.background(el)),
    }));
    const expectQuiet = () => expect.poll(async () => (await look()).fill).toBeLessThan(1.1);
    const expectProminent = async () => {
      await expect.poll(async () => (await look()).fill).toBeGreaterThanOrEqual(3);
      await expect.poll(async () => (await look()).icon).toBeGreaterThanOrEqual(3);
    };

    await expectQuiet();
    await button.hover();
    await expectProminent();
    await page.mouse.move(0, 0);
    await expectQuiet();
    await inputOf(page).focus();
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    await expect(button).toBeFocused();
    await expectProminent();
  });
}

test('#6 條件4：空清單顯示插圖、提示與鼓勵文字，有項目時全部隱藏', async ({ page }) => {
  await page.goto('./');
  const parts = [pictureOf(page), emptyOf(page), cheerOf(page)];
  for (const part of parts) await expect(part).toBeVisible();
  await add(page, '買牛奶');
  for (const part of parts) await expect(part).toBeHidden();
  await page.reload();
  await expect(textsOf(page)).toHaveText(['買牛奶']);
  for (const part of parts) await expect(part).toBeHidden();
  await deleteButtonOf(page, '買牛奶').click();
  for (const part of parts) await expect(part).toBeVisible();
});

test.describe('#6 條件5：淡入淡出', () => {
  test('新增的項目由透明淡入到完全顯示', async ({ page }) => {
    await openWithPausedClock(page);
    await inputOf(page).fill('買牛奶');
    const fade = await addButtonOf(page).evaluate((button) => {
      button.click();
      return probe.sampleFade(document.querySelector('li'));
    });
    expect(fade, '新增時要有動畫').not.toBeNull();
    expect(fade.start).toBeLessThan(0.1);
    expect(fade.middle).toBeGreaterThan(fade.start);
    expect(fade.middle).toBeLessThan(1);
    expect(fade.end).toBeGreaterThan(0.95);
    await expectSettled(page, ['買牛奶']);
  });

  test('刪除的項目淡出到透明，播完才消失', async ({ page }) => {
    await openWithPausedClock(page, ['甲', '乙']);
    const fade = await deleteButtonOf(page, '甲').evaluate((button) => {
      const li = button.closest('li');
      button.click();
      return probe.sampleFade(li);
    });
    expect(fade, '刪除時要有動畫').not.toBeNull();
    expect(fade.start).toBeGreaterThan(0.95);
    expect(fade.middle).toBeLessThan(fade.start);
    expect(fade.middle).toBeGreaterThan(0);
    expect(fade.end).toBeLessThan(0.05);
    await page.clock.runFor(Math.floor(fade.duration) - 1);
    await expect(page.locator('li')).toHaveCount(2);
    await expectSettled(page, ['乙']);
  });

  test('新增或刪除時其他項目不重播，重新整理時原有項目也不重播', async ({ page }) => {
    const played = () => page.evaluate(() => probe.played);
    await page.goto('./');
    await add(page, '甲');
    await add(page, '乙');
    // 先確認記錄工具抓得到動畫，後面的「沒有動畫」才有意義
    await expect.poll(played).toEqual(['甲', '乙']);
    await deleteButtonOf(page, '甲').click();
    await expect(textsOf(page)).toHaveText(['乙']);
    expect((await played()).filter((text) => text === '乙')).toHaveLength(1);

    await page.reload();
    await expect(textsOf(page)).toHaveText(['乙']);
    // 等畫面實際更新幾次，動畫若有播放一定已經開始
    await page.evaluate(async () => {
      for (let i = 0; i < 5; i++) await new Promise(requestAnimationFrame);
    });
    expect(await played()).toEqual([]);
    await expect(page.locator('li')).toHaveCSS('opacity', '1');
  });
});

test('#6 條件6：減少動態效果時不播動畫，新增與刪除立即完成', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openWithPausedClock(page);
  await inputOf(page).fill('買牛奶');
  // 在同一個動作裡檢查結果，沒有任何等待時間
  const added = await addButtonOf(page).evaluate((button) => {
    button.click();
    const li = document.querySelector('li');
    return { text: li.textContent.trim(), opacity: getComputedStyle(li).opacity, animations: document.getAnimations().length };
  });
  expect(added).toEqual({ text: '買牛奶', opacity: '1', animations: 0 });
  const removed = await deleteButtonOf(page, '買牛奶').evaluate((button) => {
    button.click();
    return { items: document.querySelectorAll('li').length, animations: document.getAnimations().length };
  });
  expect(removed).toEqual({ items: 0, animations: 0 });
  // 時鐘仍停住，空清單畫面也要已經出現
  await expect(emptyOf(page)).toBeVisible();
  expect(await page.evaluate(() => probe.played)).toEqual([]);
});

// 找出所有看得到的文字、圖示、插圖與輸入框外框中，對比不足的部分（文字 4.5:1，圖形 3:1）
const lowContrast = (page) => page.evaluate(() => {
  const failures = [];
  let checked = 0;
  const check = (name, foreground, back, minimum) => {
    checked++;
    const ratio = probe.contrast(foreground, back);
    if (ratio < minimum) failures.push(`${name} ${ratio.toFixed(2)}`);
  };
  for (const el of document.body.querySelectorAll('*')) {
    if (!el.checkVisibility()) continue;
    if (el.matches('svg')) {
      const stroke = probe.color(el, 'stroke');
      check('圖形線條', stroke, probe.background(el.parentElement), 3);
      for (const shape of el.querySelectorAll('*')) {
        const fill = getComputedStyle(shape).fill;
        if (fill !== 'none') check('插圖線條與填色', stroke, probe.color(shape, 'fill'), 3);
      }
    } else if (el.matches('input')) {
      check('輸入文字', probe.color(el), probe.background(el), 4.5);
      check('輸入框外框', probe.color(el, 'borderTopColor'), probe.background(el.parentElement), 3);
    } else if ([...el.childNodes].some((node) => node.nodeType === 3 && node.data.trim())) {
      check(el.textContent.trim(), probe.color(el), probe.background(el), 4.5);
    }
  }
  return { failures, checked };
});

for (const colorScheme of ['light', 'dark']) {
  test(`#6 條件7：文字、按鈕、圖示和插圖對比足夠（${colorScheme}）`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await page.goto('./');
    await expect(pictureOf(page)).toBeVisible();
    const empty = await lowContrast(page);
    expect(empty.checked).toBeGreaterThanOrEqual(10);
    expect(empty.failures).toEqual([]);
    await add(page, '買牛奶');
    await expect(textsOf(page)).toHaveText(['買牛奶']);
    const filled = await lowContrast(page);
    expect(filled.checked).toBeGreaterThanOrEqual(8);
    expect(filled.failures).toEqual([]);
  });
}

test('#6 條件7：裝置切換到深色模式時，自動換成深色背景與深色卡片', async ({ page }) => {
  await page.goto('./');
  await add(page, '買牛奶');
  expect((await surfacesOf(page)).page.luminance).toBeGreaterThan(0.7);
  await page.emulateMedia({ colorScheme: 'dark' });
  const surfaces = await surfacesOf(page);
  expect(surfaces.page.luminance).toBeLessThan(0.05);
  for (const card of surfaces.cards) {
    expect(card.isPage).toBe(false);
    expect(card.luminance).toBeLessThan(0.05);
    expect(card.contrast, '卡片與背景看得出分別').toBeGreaterThan(1.1);
  }
});

for (const width of [320, 375]) {
  test.describe(`#6 條件8：手機寬度 ${width}px`, () => {
    test.use({ viewport: { width, height: 640 }, isMobile: true, hasTouch: true });

    test('不會左右捲動，長文字換行，刪除按鈕可點範圍至少 44×44px', async ({ page }) => {
      const expectNoSideScroll = async () => {
        const result = await page.evaluate(() => {
          window.scrollTo(1000, 0);
          const scrolled = window.scrollX;
          window.scrollTo(0, 0);
          return { scrolled, width: document.documentElement.scrollWidth };
        });
        expect(result.scrolled).toBe(0);
        expect(result.width).toBeLessThanOrEqual(width);
      };
      await page.clock.setFixedTime(NOW);
      await page.goto('./');
      await expectNoSideScroll();

      const texts = ['短', 'a'.repeat(200), '很長的待辦事項'.repeat(20), `https://example.com/${'path/'.repeat(30)}`];
      for (const text of texts) await add(page, text);
      await expect(textsOf(page)).toHaveText(texts);
      await expectNoSideScroll();

      const oneLine = (await textsOf(page).first().boundingBox()).height;
      for (const i of [1, 2, 3]) {
        const text = textsOf(page).nth(i);
        const box = await text.boundingBox();
        expect(box.height).toBeGreaterThan(oneLine * 2);
        expect(box.x + box.width).toBeLessThanOrEqual(width);
        expect(await text.evaluate((el) => el.scrollWidth <= el.clientWidth || getComputedStyle(el).display === 'inline')).toBe(true);
      }

      for (const button of await itemsOf(page).getByRole('button').all()) {
        await button.scrollIntoViewIfNeeded();
        const area = await button.evaluate((el) => {
          const { left, top, width: w, height: h } = el.getBoundingClientRect();
          const [x, y] = [left + w / 2, top + h / 2];
          const hit = (dx, dy) => el.contains(document.elementFromPoint(x + dx, y + dy));
          return {
            width: Math.round(w * 100) / 100,
            height: Math.round(h * 100) / 100,
            right: left + w,
            edgesHit: [hit(-21, 0), hit(21, 0), hit(0, -21), hit(0, 21)],
          };
        });
        expect(area.width).toBeGreaterThanOrEqual(44);
        expect(area.height).toBeGreaterThanOrEqual(44);
        expect(area.right).toBeLessThanOrEqual(width);
        expect(area.edgesHit).toEqual([true, true, true, true]);
      }
      await deleteButtonOf(page, texts[1]).tap();
      await expect(textsOf(page)).toHaveText([texts[0], texts[2], texts[3]]);
    });
  });
}

test.describe('#6 條件9：原有功能不變（動畫途中的操作）', () => {
  test('淡出途中重新整理，被刪的項目不會復活', async ({ page }) => {
    await openWithPausedClock(page, ['甲', '乙', '丙']);
    await deleteButtonOf(page, '乙').click();
    await expect(page.locator('li'), '確認仍在淡出途中').toHaveCount(3);
    await page.reload();
    await expect(textsOf(page)).toHaveText(['甲', '丙']);
    await expectSettled(page, ['甲', '丙']);
  });

  test('淡出途中再新增、再刪除另一項，結果與順序正確且無殘留', async ({ page }) => {
    await openWithPausedClock(page, ['甲', '乙', '丙']);
    await deleteButtonOf(page, '乙').click();
    await add(page, '丁');
    await page.clock.runFor(50); // 讓兩次淡出的時間錯開
    await deleteButtonOf(page, '甲').click();
    await expect(page.locator('li'), '確認兩項都在淡出途中').toHaveCount(4);
    await expectSettled(page, ['丙', '丁']);
  });

  test('最後一項淡出途中新增，不會誤顯示空清單畫面', async ({ page }) => {
    await openWithPausedClock(page, ['甲']);
    await deleteButtonOf(page, '甲').click();
    await add(page, '乙');
    await expectSettled(page, ['乙']);
  });

  test('剛新增、還在淡入時就刪除，不會殘留', async ({ page }) => {
    await openWithPausedClock(page, ['甲']);
    await add(page, '乙');
    await deleteButtonOf(page, '乙').click();
    await expectSettled(page, ['甲']);
  });

  test('連點同一個刪除按鈕，只刪除該項', async ({ page }) => {
    await openWithPausedClock(page, ['重複', '重複', '丙']);
    await itemsOf(page).first().getByRole('button').evaluate((button) => { button.click(); button.click(); });
    await expectSettled(page, ['重複', '丙']);
  });

  test('刪除後鍵盤焦點落在鄰近項目，全部刪完回到輸入框', async ({ page }) => {
    await openWithPausedClock(page, ['甲', '乙', '丙']);
    const steps = [
      ['乙', deleteButtonOf(page, '丙')], // 中間項目：到下一項
      ['丙', deleteButtonOf(page, '甲')], // 最後一項：到前一項
      ['甲', inputOf(page)],
    ];
    await deleteButtonOf(page, '乙').focus();
    for (const [text, next] of steps) {
      await expect(deleteButtonOf(page, text)).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(next).toBeFocused();
      await page.clock.runFor(5000);
      await expect(next, '項目消失後焦點不能跑掉').toBeFocused();
    }
    await expectSettled(page, []);
  });
});

test('#6 條件10：不載入外部資源，圖示與插圖都在自己的檔案裡', async ({ page, baseURL }) => {
  const failed = [];
  page.on('response', (response) => { if (response.status() >= 400) failed.push(response.url()); });
  await page.goto('./', { waitUntil: 'networkidle' });
  await expect(pictureOf(page)).toBeVisible();
  await add(page, '買牛奶');
  await deleteButtonOf(page, '買牛奶').hover();
  await page.emulateMedia({ colorScheme: 'dark' });
  await deleteButtonOf(page, '買牛奶').click();
  await expect(emptyOf(page)).toBeVisible();
  await page.waitForLoadState('networkidle');
  expect(externalRequests).toEqual([]);
  expect(failed).toEqual([]);

  // 沒用到的外部字型或圖片不會發出請求，所以也檢查原始碼
  const source = await (await page.request.get(baseURL)).text();
  expect(source.match(/(?:src|href|srcset)\s*=\s*["']?\s*(?:https?:)?\/\/[^"'\s>]*|url\(\s*["']?(?:https?:)?\/\/[^)]*|@import[^;]*/gi) ?? []).toEqual([]);
});
