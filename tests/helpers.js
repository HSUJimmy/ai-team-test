const STORAGE_KEY = 'ai-team-test:todos';

const inputOf = (page) => page.getByRole('textbox', { name: '待辦事項' });
const addButtonOf = (page) => page.getByRole('button', { name: '新增', exact: true });
const itemsOf = (page) => page.getByRole('listitem');
const textsOf = (page) => page.locator('li span');
const emptyOf = (page) => page.getByText('目前沒有待辦事項');
const deleteButtonOf = (page, text) => page.getByRole('button', { name: `刪除：${text}`, exact: true });

async function add(page, text) {
  await inputOf(page).fill(text);
  await addButtonOf(page).click();
}

module.exports = { STORAGE_KEY, inputOf, addButtonOf, itemsOf, textsOf, emptyOf, deleteButtonOf, add };
