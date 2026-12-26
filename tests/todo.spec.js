const { test, expect } = require('@playwright/test');

const STORAGE_KEY = 'ai-team-test:todos';

const inputOf = (page) => page.getByRole('textbox', { name: '待辦事項' });
const addButtonOf = (page) => page.getByRole('button', { name: '新增', exact: true });
const itemsOf = (page) => page.getByRole('listitem');
const textsOf = (page) => page.locator('li span');
const emptyOf = (page) => page.getByText('目前沒有待辦事項');

async function add(page, text) {
  await inputOf(page).fill(text);
  await addButtonOf(page).click();
}

test.beforeEach(async ({ context, page, baseURL }) => {
  // 擋掉所有外部網路，測試結果不受外部服務影響
  await context.route((url) => url.origin !== new URL(baseURL).origin, (route) => route.abort());
  await page.goto('./');
});

test('條件1：首頁有輸入框、「新增」按鈕和待辦清單', async ({ page }) => {
  await expect(inputOf(page)).toBeVisible();
  await expect(addButtonOf(page)).toBeVisible();
  await expect(page.getByRole('heading', { name: '待辦清單' })).toBeVisible();
  await add(page, '買牛奶');
  await expect(page.getByRole('list', { name: '待辦清單' })).toBeVisible();
});

test('條件2：按「新增」後項目立刻出現，輸入框清空', async ({ page }) => {
  await add(page, '買牛奶');
  await expect(textsOf(page)).toHaveText(['買牛奶']);
  await expect(inputOf(page)).toHaveValue('');
});

test('條件2：按 Enter 後項目立刻出現，輸入框清空', async ({ page }) => {
  await inputOf(page).fill('買牛奶');
  await inputOf(page).press('Enter');
  await expect(textsOf(page)).toHaveText(['買牛奶']);
  await expect(inputOf(page)).toHaveValue('');
});

test('條件3：重新整理後項目仍在，順序不變', async ({ page }) => {
  for (const text of ['丙', '甲', '乙']) await add(page, text);
  await expect(textsOf(page)).toHaveText(['丙', '甲', '乙']);
  await page.reload();
  await expect(textsOf(page)).toHaveText(['丙', '甲', '乙']);
});

test('條件4：每項都有「刪除」按鈕，只刪除該項，重新整理後不再出現', async ({ page }) => {
  for (const text of ['甲', '乙', '丙']) await add(page, text);
  const buttons = itemsOf(page).getByRole('button');
  await expect(buttons).toHaveText(['刪除', '刪除', '刪除']);
  await page.getByRole('button', { name: '刪除：乙', exact: true }).click();
  await expect(textsOf(page)).toHaveText(['甲', '丙']);
  await page.reload();
  await expect(textsOf(page)).toHaveText(['甲', '丙']);
});

test('條件4：內容相同的項目只刪掉被按的那個', async ({ page }) => {
  for (const text of ['重複', '中間', '重複', '最後']) await add(page, text);
  await itemsOf(page).nth(2).getByRole('button').click();
  // 用「中間」的位置分辨刪掉的是哪一個「重複」
  await expect(textsOf(page)).toHaveText(['重複', '中間', '最後']);
  await page.reload();
  await expect(textsOf(page)).toHaveText(['重複', '中間', '最後']);
});

for (const [label, value] of [['沒輸入文字', ''], ['只輸入半形空白', '   '], ['只輸入全形空白', '\u3000\u3000']]) {
  test(`條件5：${label}時，按「新增」或 Enter 都不會新增`, async ({ page }) => {
    await add(page, '既有項目');
    await add(page, value);
    await inputOf(page).fill(value);
    await inputOf(page).press('Enter');
    // 再新增一項，確認前面的操作都已處理完且沒有多出項目
    await add(page, '下一項');
    await expect(textsOf(page)).toHaveText(['既有項目', '下一項']);
  });
}

test('條件6：清單沒有項目時顯示提示，有項目時隱藏', async ({ page }) => {
  await expect(emptyOf(page)).toBeVisible();
  await expect(itemsOf(page)).toHaveCount(0);
  await add(page, '買牛奶');
  await expect(emptyOf(page)).toBeHidden();
  await page.getByRole('button', { name: '刪除：買牛奶' }).click();
  await expect(emptyOf(page)).toBeVisible();
  await page.reload();
  await expect(emptyOf(page)).toBeVisible();
});

test('條件7：首頁連結可以打開進度看板', async ({ page }) => {
  await page.getByRole('link', { name: '進度看板' }).click();
  await expect(page).toHaveURL(/\/ai-team-test\/dashboard\/(index\.html)?$/);
  await expect(page.getByRole('heading', { level: 1, name: '進度看板' })).toBeVisible();
});

test('補充：輸入 HTML 標籤只當純文字顯示', async ({ page }) => {
  const html = '<img src=x onerror="window.hacked=true"><b>粗體</b>';
  await add(page, html);
  await expect(textsOf(page)).toHaveText([html]);
  await page.reload();
  await expect(textsOf(page)).toHaveText([html]);
  await expect(page.locator('li img, li b')).toHaveCount(0);
  expect(await page.evaluate(() => window.hacked)).toBeUndefined();
});

for (const [label, value] of [['不是 JSON', '{壞掉'], ['不是陣列', '{"a":1}'], ['陣列內容不對', '[null, 1, {"id": 5}]']]) {
  test(`補充：儲存內容損壞（${label}）時頁面仍可使用`, async ({ page }) => {
    await page.evaluate(([key, raw]) => localStorage.setItem(key, raw), [STORAGE_KEY, value]);
    await page.reload();
    await expect(emptyOf(page)).toBeVisible();
    await add(page, '買牛奶');
    await expect(textsOf(page)).toHaveText(['買牛奶']);
    await page.reload();
    await expect(textsOf(page)).toHaveText(['買牛奶']);
  });
}
