/**
 * Public career profile in a real browser, as each kind of visitor: anonymous, another student, the owner and an
 * admin. Data comes from the seeded API (serve-api.ts); everything goes through the Next.js gateway.
 */
import fs from 'node:fs';
import { expect, test, type BrowserContext, type Page } from '@playwright/test';

type Fixtures = { password: string; owner: { id: string; email: string; handle: string }; student: { email: string }; admin: { email: string } };
const fx = (): Fixtures => JSON.parse(fs.readFileSync(process.env.COLLABORATE_E2E_FIXTURES!, 'utf8'));

async function signIn(context: BrowserContext, email: string) {
  const r = await context.request.post('/api/auth/login', { data: { email, password: fx().password } });
  expect(r.status(), await r.text()).toBe(200);
}

async function openPublic(page: Page, handle: string) {
  await page.goto(`/p/${handle}`);
  await expect(page.getByRole('status')).toHaveCount(0); // loading finished
}

test('anonymous visitor reads the whole career profile without signing in, and nothing private', async ({ page }) => {
  const { owner } = fx();
  await openPublic(page, owner.handle);
  const main = page.getByTestId('public-profile');
  await expect(main.getByRole('heading', { level: 1, name: /Asha Rao/ })).toBeVisible();
  await expect(main.getByText('Working towards AI Engineer')).toBeVisible();

  const skills = page.getByTestId('public-skills');
  await expect(skills.getByText('Python')).toBeVisible();
  await expect(skills.getByText('Proficient · Verified')).toBeVisible();
  await expect(skills.getByText('Docker')).toBeVisible();

  const market = page.getByTestId('public-market');
  await expect(market.getByRole('heading', { name: 'Market alignment: AI Engineer' })).toBeVisible();
  await expect(market.getByText(/2,914 deduplicated JDs from 1,602 companies/)).toBeVisible();
  await expect(market.getByRole('row', { name: /Python 85% Has it \(verified\)/ })).toBeVisible();
  await expect(market.getByRole('row', { name: /Model Deployment 41% Gap/ })).toBeVisible();
  await expect(market.getByText('Has 7 of 12 required skills · demonstrated 3 of 12')).toBeVisible();

  await expect(page.getByTestId('public-gaps').getByText(/Model Deployment/)).toBeVisible();
  await expect(page.getByTestId('public-gaps').getByText(/Kubernetes/)).toBeVisible();
  await expect(page.getByTestId('public-roadmap').getByText('Named in 41% of AI Engineer JDs', { exact: false })).toBeVisible();
  await expect(page.getByTestId('public-github').getByRole('link', { name: 'asha/rag-assistant' })).toHaveAttribute('href', 'https://github.com/asha/rag-assistant');
  await expect(page.getByTestId('public-coding-leetcode')).toContainText('240 problems solved');
  await expect(page.getByTestId('public-projects')).toContainText('RAG study assistant');

  // Read-only: no edit or report controls, and no private data in the page.
  await expect(page.getByRole('button', { name: 'Report profile' })).toHaveCount(0);
  await expect(page.getByText('Sign in to Collaborate to report this profile.')).toBeVisible();
  const html = await page.content();
  expect(html).not.toContain(owner.email);
  expect(html).not.toContain(owner.id);
  expect(html).not.toContain('ait-e2e-subject');
});

test('another student sees the same profile and can report it', async ({ browser }) => {
  const { owner, student } = fx();
  const context = await browser.newContext();
  await signIn(context, student.email);
  const page = await context.newPage();
  await openPublic(page, owner.handle);
  await expect(page.getByTestId('public-market')).toBeVisible();
  await page.getByRole('button', { name: 'Report profile' }).click();
  await page.getByLabel('Why are you reporting this profile?').fill('Looks like a copied profile');
  await page.getByRole('button', { name: 'Send report' }).click();
  await expect(page.getByText('Thanks. A moderator will review this profile.')).toBeVisible();
  await context.close();
});

test('owner sees the notice and share link, switches to Private (anonymous visitors lose access) and back', async ({ browser }) => {
  const { owner } = fx();
  const context = await browser.newContext();
  await signIn(context, owner.email);
  const page = await context.newPage();
  await page.goto('/?view=settings');
  const card = page.getByTestId('public-profile-settings');
  await expect(card.getByTestId('public-profile-notice')).toHaveText('Your career profile is publicly visible to other students and anyone with its link.');
  await expect(card.getByTestId('public-profile-link')).toHaveText(new RegExp(`/p/${owner.handle}$`));
  await expect(card.getByTestId('public-profile-views')).toContainText(/\d+ profile views? in the last 90 days/);
  const sw = card.getByRole('switch', { name: 'Public career profile' });
  await expect(sw).toHaveAttribute('aria-checked', 'true');

  await sw.click();
  await expect(sw).toHaveAttribute('aria-checked', 'false');
  await expect(card.getByTestId('public-profile-notice')).toHaveText('Your career profile is private. Only you can open its link.');

  const anon = await browser.newPage();
  await anon.goto(`/p/${owner.handle}`);
  await expect(anon.getByTestId('public-profile-missing')).toBeVisible();
  await expect(anon.getByText('Asha Rao')).toHaveCount(0);

  // The owner can still open their own page and is told it is private.
  const own = await context.newPage();
  await openPublic(own, owner.handle);
  await expect(own.getByLabel('Your profile visibility')).toContainText('Your profile is private.');

  await sw.click();
  await expect(sw).toHaveAttribute('aria-checked', 'true');
  await anon.reload();
  await expect(anon.getByTestId('public-profile')).toBeVisible();
  await anon.close();
  await context.close();
});

test('admin sees the reported profile in the Admin Console, hides it, and restores it', async ({ browser }) => {
  const { owner, admin } = fx();
  const context = await browser.newContext();
  await signIn(context, admin.email);
  const page = await context.newPage();
  await page.goto('/');
  await page.getByRole('button', { name: 'Admin Console' }).click();
  await page.getByRole('button', { name: 'Reported Profiles' }).click();
  const panel = page.getByTestId('admin-public-profiles');
  const row = panel.getByRole('row', { name: /Asha Rao/ });
  await expect(row).toContainText('1 open');
  await expect(row).toContainText('Looks like a copied profile');
  await row.getByRole('textbox').fill('Verified the report');
  await row.getByRole('button', { name: 'Hide profile' }).click();
  await expect(row).toContainText('Hidden by moderator');

  const anon = await browser.newPage();
  await anon.goto(`/p/${owner.handle}`);
  await expect(anon.getByTestId('public-profile-missing')).toBeVisible();

  await row.getByRole('button', { name: 'Restore profile' }).click();
  await expect(row).toContainText('Public');
  await anon.reload();
  await expect(anon.getByTestId('public-profile')).toBeVisible();
  await anon.close();
  await context.close();
});
