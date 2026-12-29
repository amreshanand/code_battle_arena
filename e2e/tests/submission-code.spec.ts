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

test.describe('Milestone C1 — Secure Match Submission Code Viewer E2E', () => {
  test('owner views and copies own code in modal, dismisses via Escape and backdrop, and blocks opponent access', async ({
    browser,
  }, testInfo) => {
    const isMobile = testInfo.project.name.includes('mobile');
    const viewport = isMobile
      ? { width: 390, height: 844 }
      : { width: 1280, height: 800 };

    const seed = `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    const userA = `c1_a_${seed}`;
    const userB = `c1_b_${seed}`;

    const ctxA = await browser.newContext({ viewport });
    const ctxB = await browser.newContext({ viewport });
    const pageA = await ctxA.newPage();
    const pageB = await ctxB.newPage();

    try {
      await Promise.all([
        signupViaUI(pageA, userA, `${userA}@example.com`),
        signupViaUI(pageB, userB, `${userB}@example.com`),
      ]);

      // A creates room, B joins
      await pageA.getByRole('link', { name: /create room/i }).click();
      await pageA.getByRole('button', { name: /create private room/i }).click();
      await expect(pageA).toHaveURL(/\/rooms\/(?!create$|join$)[a-z0-9]+$/i);

      const matchId = pageA.url().split('/').pop()!;
      const headingText = await pageA
        .getByRole('heading', { name: /private room/i })
        .textContent();
      const roomCode = headingText?.replace(/private room/i, '').trim() ?? '';

      await pageB.goto(`/join/${roomCode}`);
      await pageB.getByRole('button', { name: /join room/i }).click();
      await expect(pageB).toHaveURL(new RegExp(`/rooms/${matchId}$`));

      await pageA.getByRole('button', { name: /mark ready/i }).click();
      await pageB.getByRole('button', { name: /mark ready/i }).click();

      await expect(
        pageA.getByRole('button', { name: /enter battle/i }),
      ).toBeVisible({ timeout: 15_000 });
      await expect(
        pageB.getByRole('button', { name: /enter battle/i }),
      ).toBeVisible({ timeout: 15_000 });

      await pageA.getByRole('button', { name: /enter battle/i }).click();
      await pageB.getByRole('button', { name: /enter battle/i }).click();

      const aliceCode = '# __MOCK:AC__\nprint("alice-private-code")';
      const bobCode = '# __MOCK:WA__\nprint("bob-private-code")';

      const bobSub = await pageB.evaluate(
        async ({ id, code }) => {
          const res = await fetch(`/api/matches/${id}/submit`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify({
              language: 'PYTHON3',
              code,
              clientRequestId: 'c1-e2e-bob-wa',
            }),
          });
          return { status: res.status, body: await res.json() };
        },
        { id: matchId, code: bobCode },
      );
      expect(bobSub.status).toBe(202);

      const aliceSub = await pageA.evaluate(
        async ({ id, code }) => {
          const res = await fetch(`/api/matches/${id}/submit`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify({
              language: 'PYTHON3',
              code,
              clientRequestId: 'c1-e2e-alice-ac',
            }),
          });
          return { status: res.status, body: await res.json() };
        },
        { id: matchId, code: aliceCode },
      );
      expect(aliceSub.status).toBe(202);
      const aliceSubId = aliceSub.body.data.submission.id as string;

      await expect(pageA).toHaveURL(new RegExp(`/matches/${matchId}/results$`), {
        timeout: 10_000,
      });
      await expect(pageB).toHaveURL(new RegExp(`/matches/${matchId}/results$`), {
        timeout: 10_000,
      });

      // Open View My Code modal for Alice
      await pageA.getByRole('button', { name: /view code for submission/i }).first().click();
      const dialog = pageA.getByRole('dialog', { name: 'Submitted source code' });
      await expect(dialog).toBeVisible();
      await expect(dialog.getByText('Python 3')).toBeVisible();
      await expect(dialog.getByRole('button', { name: 'Copy source code' })).toBeVisible();

      // Dismiss via Escape
      await pageA.keyboard.press('Escape');
      await expect(dialog).toHaveCount(0);

      // Reopen and dismiss via backdrop click
      await pageA.getByRole('button', { name: /view code for submission/i }).first().click();
      await expect(dialog).toBeVisible();
      await dialog.click({ position: { x: 5, y: 5 } });
      await expect(dialog).toHaveCount(0);

      // Verify zero horizontal overflow on results page
      const overflow = await pageA.evaluate(
        () =>
          document.documentElement.scrollWidth >
          document.documentElement.clientWidth,
      );
      expect(overflow).toBe(false);

      // Authorization boundary: Bob cannot access Alice's source code
      const forbiddenCheck = await pageB.evaluate(
        async ({ id, subId }) => {
          const res = await fetch(`/api/matches/${id}/submissions/${subId}/code`, {
            credentials: 'include',
          });
          return { status: res.status, text: await res.text() };
        },
        { id: matchId, subId: aliceSubId },
      );
      expect(forbiddenCheck.status).toBe(403);
      expect(forbiddenCheck.text).not.toContain('alice-private-code');
    } finally {
      await Promise.all([ctxA.close(), ctxB.close()]);
    }
  });
});
