// Local-only UI verification. Requires the preview at 5190 and the existing
// demo-cis-staff-cash emulators at 8196/9196. No fixed credentials are embedded.
const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const project = 'demo-cis-staff-cash';
const origin = 'http://127.0.0.1:5190';
const firestore = `http://127.0.0.1:8196/v1/projects/${project}/databases/(default)/documents`;
const auth = 'http://127.0.0.1:9196';
const password = randomBytes(18).toString('hex');
const run = Date.now().toString(36);
const accounts = [];
const paths = [];
const errors = [];
let browser;
const seed = async (path, data) => {
  const fields = Object.fromEntries(Object.entries(data).map(([key, value]) => [key,
    typeof value === 'boolean' ? { booleanValue: value } : typeof value === 'number' ? { integerValue: String(value) } : { stringValue: value }
  ]));
  const response = await fetch(`${firestore}/${path}`, { method: 'PATCH', headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' }, body: JSON.stringify({ fields }) });
  if (!response.ok) throw Error(`Local account seed failed: ${response.status}`);
  paths.push(path);
};
(async () => {
  assert.equal(new URL(firestore).hostname, '127.0.0.1');
  assert.equal(new URL(auth).hostname, '127.0.0.1');
  browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe' });
  for (const role of ['Staff', 'Admin']) {
    const email = `privacy-${run}-${role.toLowerCase()}@example.test`;
    const response = await fetch(`${auth}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=local-test`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password, returnSecureToken: true })
    });
    const account = await response.json();
    if (!response.ok) throw Error('Local test account creation failed');
    accounts.push(account);
    await seed(`users/${account.localId}`, { uid: account.localId, email, name: `Privacy ${role}`, role, shopId: 'SHOP_A', active: true });
    if (role === 'Staff') await seed(`staffCashAccounts/SHOP_A_${account.localId}`, {
      uid: account.localId, name: 'Privacy Staff', shopId: 'SHOP_A', availableBalance: 0, totalCollections: 0, totalExpenses: 0, totalTransferredIn: 0, totalTransferredOut: 0
    });
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    await context.route('**/*', (route) => ['127.0.0.1', 'localhost'].includes(new URL(route.request().url()).hostname) ? route.continue() : route.abort());
    const page = await context.newPage();
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(origin);
    await page.getByLabel('Email', { exact: true }).waitFor();
    assert.equal(await page.getByLabel('Email', { exact: true }).inputValue(), '');
    assert.equal(await page.getByLabel('Password', { exact: true }).inputValue(), '');
    assert.doesNotMatch(await page.locator('body').innerText(), /demo|@cash\.local|DevCash/i);
    await page.getByLabel('Email', { exact: true }).fill(email);
    await page.getByLabel('Password', { exact: true }).fill(password);
    await page.getByRole('button', { name: `${role} login`, exact: true }).click();
    await page.locator('.balance-label').waitFor();
    if (role === 'Staff') {
      assert.equal(await page.getByRole('region', { name: 'Cash totals', exact: true }).count(), 0);
      assert.equal(await page.locator('.summary-grid').count(), 0);
      for (const action of ['Add Expense', 'Transfer Money', 'Purchases', 'EMI']) assert.equal(await page.getByRole('button', { name: action, exact: true }).count(), 1);
      for (const category of ['collections', 'expenses', 'transfers-in', 'transfers-out']) {
        await page.goto(`${origin}/history/${category}`);
        await page.getByRole('heading', { name: 'History', exact: true }).waitFor();
        assert.equal(new URL(page.url()).pathname, '/history');
      }
      console.log('PASS: Staff sees own balance and action buttons, no sensitive totals, all four direct category URLs redirect to personal History');
    } else {
      const totals = page.locator('.summary-grid');
      await totals.waitFor();
      for (const label of ['Collections', 'Expenses', 'Transferred In', 'Transferred Out']) assert.equal(await totals.getByText(label, { exact: true }).count(), 1);
      await totals.getByRole('button', { name: /^Collections/ }).click();
      await page.getByRole('heading', { name: 'Collections', exact: true }).waitFor();
      console.log('PASS: Admin retains all four summary tiles and their category pages');
    }
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth), false);
    await context.close();
  }
  assert.deepEqual(errors, []);
  console.log('PASS: Both login screens have empty fields and no demo credentials or shortcuts; no mobile overflow');
})().catch((error) => { console.error(error.message); process.exitCode = 1; }).finally(async () => {
  await browser?.close();
  for (const path of paths) await fetch(`${firestore}/${path}`, { method: 'DELETE', headers: { Authorization: 'Bearer owner' } });
  for (const account of accounts) await fetch(`${auth}/identitytoolkit.googleapis.com/v1/accounts:delete?key=local-test`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ idToken: account.idToken })
  });
});
