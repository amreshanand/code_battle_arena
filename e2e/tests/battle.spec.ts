import { expect, test } from '@playwright/test';

async function signupViaUI(
  page: import('@playwright/test').Page,
  username: string,
  email: string,
) {
  await page.goto('/signup');
  await page.locator('input[name="username"]').fill(username);
  await page.locator('input[name="email"]').fill(email);
  await page.locator('input[name="password"]').fill('Password123');
  await page.getByRole('button', { name: /create account/i }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
}

test.describe('Phase 3 M5 Battle & Results E2E', () => {
  test('two players complete a mock-judged battle, see persisted results after refresh, and isolate outsiders', async ({
    browser,
  }, testInfo) => {
    const isMobile = testInfo.project.name.includes('mobile');
    const viewport = isMobile
      ? { width: 390, height: 844 }
      : { width: 1280, height: 800 };

    const seed = `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    const userA = `btl_a_${seed}`;
    const userB = `btl_b_${seed}`;
    const userC = `btl_c_${seed}`;

    const ctxA = await browser.newContext({ viewport });
    const ctxB = await browser.newContext({ viewport });
    const ctxC = await browser.newContext({ viewport });

    const pageA = await ctxA.newPage();
    const pageB = await ctxB.newPage();
    const pageC = await ctxC.newPage();

    try {
      await Promise.all([
        signupViaUI(pageA, userA, `${userA}@example.com`),
        signupViaUI(pageB, userB, `${userB}@example.com`),
        signupViaUI(pageC, userC, `${userC}@example.com`),
      ]);

      // A creates room
      await pageA.getByRole('link', { name: /create room/i }).click();
      await pageA.getByRole('button', { name: /create private room/i }).click();
      await expect(pageA).toHaveURL(/\/rooms\/(?!create$|join$)[a-z0-9]+$/i);

      const matchId = pageA.url().split('/').pop()!;
      const headingText = await pageA
        .getByRole('heading', { name: /private room/i })
        .textContent();
      const roomCode = headingText?.replace(/private room/i, '').trim() ?? '';

      // B joins
      await pageB.goto(`/join/${roomCode}`);
      await pageB.getByRole('button', { name: /join room/i }).click();
      await expect(pageB).toHaveURL(new RegExp(`/rooms/${matchId}$`));

      // Both ready -> countdown -> LIVE
      await pageA.getByRole('button', { name: /mark ready/i }).click();
      await pageB.getByRole('button', { name: /mark ready/i }).click();

      await expect(pageA.getByRole('button', { name: /enter battle/i })).toBeVisible({
        timeout: 15_000,
      });
      await expect(pageB.getByRole('button', { name: /enter battle/i })).toBeVisible({
        timeout: 15_000,
      });

      // Enter battle workspace
      await pageA.getByRole('button', { name: /enter battle/i }).click();
      await pageB.getByRole('button', { name: /enter battle/i }).click();
      await expect(pageA).toHaveURL(new RegExp(`/battle/${matchId}$`));
      await expect(pageB).toHaveURL(new RegExp(`/battle/${matchId}$`));

      // B submits a Wrong Answer via authenticated browser context
      const waRes = await pageB.evaluate(async (id) => {
        const res = await fetch(`/api/matches/${id}/submit`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({
            language: 'PYTHON3',
            code: '# __MOCK:WA__',
            clientRequestId: 'e2e-bob-wa-1',
          }),
        });
        return res.status;
      }, matchId);
      expect(waRes).toBe(202);

      // A submits an Accepted solution -> both navigate to results
      const acRes = await pageA.evaluate(async (id) => {
        const res = await fetch(`/api/matches/${id}/submit`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({
            language: 'PYTHON3',
            code: '# __MOCK:AC__',
            clientRequestId: 'e2e-alice-ac-1',
          }),
        });
        return res.status;
      }, matchId);
      expect(acRes).toBe(202);

      await expect(pageA).toHaveURL(new RegExp(`/matches/${matchId}/results$`), {
        timeout: 10_000,
      });
      await expect(pageB).toHaveURL(new RegExp(`/matches/${matchId}/results$`), {
        timeout: 10_000,
      });

      await expect(pageA.getByRole('heading', { name: /you won/i })).toBeVisible();
      await expect(pageB.getByRole('heading', { name: /you lost/i })).toBeVisible();

      // Zero horizontal overflow on results page
      for (const p of [pageA, pageB]) {
        const overflow = await p.evaluate(
          () =>
            document.documentElement.scrollWidth >
            document.documentElement.clientWidth,
        );
        expect(overflow).toBe(false);
      }

      // Refresh results page and verify persistence
      await pageA.reload();
      await expect(pageA.getByRole('heading', { name: /you won/i })).toBeVisible();
      await expect(pageA.getByText('Accepted').first()).toBeVisible();

      // Attempting to re-enter /battle/:matchId redirects back to results
      await pageA.goto(`/battle/${matchId}`);
      await expect(pageA).toHaveURL(new RegExp(`/matches/${matchId}/results$`));

      // Outsider C cannot access results API
      const outsiderStatus = await pageC.evaluate(async (id) => {
        const res = await fetch(`/api/matches/${id}/results`, {
          credentials: 'include',
        });
        return res.status;
      }, matchId);
      expect(outsiderStatus).toBe(403);
    } finally {
      await Promise.all([ctxA.close(), ctxB.close(), ctxC.close()]);
    }
  });
});
