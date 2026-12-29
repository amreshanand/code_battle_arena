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

test.describe('Phase 2 Private 1v1 Rooms E2E', () => {
  test('two users create, join via invite, sync ready & presence, reject 3rd player, and check layouts', async ({
    browser,
  }, testInfo) => {
    const isMobile = testInfo.project.name.includes('mobile');
    const viewport = isMobile
      ? { width: 390, height: 844 }
      : { width: 1280, height: 800 };

    const seed = `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    const userA = `e2e_a_${seed}`;
    const userB = `e2e_b_${seed}`;
    const userC = `e2e_c_${seed}`;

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

      // User A creates a room
      await pageA.getByRole('link', { name: /create room/i }).click();
      await expect(pageA).toHaveURL(/\/rooms\/create$/);
      await pageA.getByRole('button', { name: /create private room/i }).click();
      await expect(pageA).toHaveURL(/\/rooms\/(?!create$|join$)[a-z0-9]+$/i);

      const roomUrl = pageA.url();
      const matchId = roomUrl.split('/').pop()!;
      const headingText = await pageA
        .getByRole('heading', { name: /private room/i })
        .textContent();
      const roomCode = headingText?.replace(/private room/i, '').trim() ?? '';
      expect(roomCode).toMatch(/^[A-Z0-9]{8}$/);

      // User B tests invalid code first
      await pageB.goto('/rooms/join');
      await pageB.locator('input[name="roomCode"]').fill('INVALID1');
      await pageB.getByRole('button', { name: /find room/i }).click();
      await expect(pageB.getByRole('alert')).toContainText(/not found/i);

      // User B opens shareable invite link and joins
      await pageB.goto(`/join/${roomCode}`);
      await expect(pageB.getByText(userA)).toBeVisible();
      await pageB.getByRole('button', { name: /join room/i }).click();
      await expect(pageB).toHaveURL(new RegExp(`/rooms/${matchId}$`));

      // Both A and B see each other in real time
      await expect(pageA.getByText(userB)).toBeVisible();
      await expect(pageB.getByText(userA)).toBeVisible();

      // Check zero horizontal overflow on Waiting Room
      for (const p of [pageA, pageB]) {
        const overflow = await p.evaluate(
          () =>
            document.documentElement.scrollWidth >
            document.documentElement.clientWidth,
        );
        expect(overflow).toBe(false);
      }

      // User C (3rd player) tries to join full room
      await pageC.goto(`/join/${roomCode}`);
      await expect(pageC.getByText(/room is full/i)).toBeVisible();

      // Both A and B mark ready
      await pageA.getByRole('button', { name: /mark ready/i }).click();
      await pageB.getByRole('button', { name: /mark ready/i }).click();

      await expect(pageA.getByText(/both players are ready/i)).toBeVisible();
      await expect(pageB.getByText(/both players are ready/i)).toBeVisible();

      // User B closes tab -> User A sees Disconnected
      await pageB.close();
      await expect(pageA.getByText(/disconnected/i)).toBeVisible();

      // User B reconnects in a new page -> User A sees Connected again
      const pageB2 = await ctxB.newPage();
      await pageB2.goto(`/rooms/${matchId}`);
      await expect(pageA.getByText(/disconnected/i)).toHaveCount(0);
      await expect(pageB2.getByText(/both players are ready/i)).toBeVisible();
    } finally {
      await Promise.all([ctxA.close(), ctxB.close(), ctxC.close()]);
    }
  });

  test('guards join-by-id with invite code, supports Escape on leave dialog, and revokes sockets on logout', async ({
    browser,
  }, testInfo) => {
    const isMobile = testInfo.project.name.includes('mobile');
    const seed = `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    const userA = `e2g_a_${seed}`;
    const userB = `e2g_b_${seed}`;

    const ctxA = await browser.newContext();
    const ctxB = await browser.newContext();
    const pageA = await ctxA.newPage();
    const pageB = await ctxB.newPage();

    try {
      await Promise.all([
        signupViaUI(pageA, userA, `${userA}@example.com`),
        signupViaUI(pageB, userB, `${userB}@example.com`),
      ]);

      await pageA.goto('/rooms/create');
      await pageA.getByRole('button', { name: /create private room/i }).click();
      await expect(pageA).toHaveURL(/\/rooms\/(?!create$|join$)[a-z0-9]+$/i);
      const matchId = pageA.url().split('/').pop()!;
      const headingText = await pageA
        .getByRole('heading', { name: /private room/i })
        .textContent();
      const roomCode = headingText?.replace(/private room/i, '').trim() ?? '';

      // Join-by-id without the invite code or with a mismatched code is denied.
      const missingCode = await pageB.request.post(`/api/matches/${matchId}/join`);
      expect(missingCode.status()).toBe(400);
      const wrongCode = await pageB.request.post(`/api/matches/${matchId}/join`, {
        data: { roomCode: 'WRONGCODE' },
      });
      expect(wrongCode.status()).toBe(403);
      expect((await wrongCode.json()).error.code).toBe('ROOM_CODE_MISMATCH');

      const validJoin = await pageB.request.post(`/api/matches/${matchId}/join`, {
        data: { roomCode },
      });
      expect(validJoin.status()).toBe(200);

      await pageB.goto(`/rooms/${matchId}`);
      await expect(pageA.getByText(userB)).toBeVisible();

      // Leave confirmation modal closes on Escape.
      await pageA.getByRole('button', { name: /leave room/i }).click();
      await expect(pageA.getByRole('dialog')).toBeVisible();
      await pageA.keyboard.press('Escape');
      await expect(pageA.getByRole('dialog')).toHaveCount(0);

      // Logging out terminates live sockets so B observes A as disconnected.
      if (isMobile) {
        await pageA.getByRole('button', { name: 'Open navigation menu' }).click();
        const drawer = pageA.getByRole('dialog', { name: 'Navigation menu' });
        await drawer.getByRole('button', { name: /sign out/i }).click();
      } else {
        await pageA.getByRole('button', { name: /sign out/i }).click();
      }
      await expect(pageB.getByText(userA)).toBeVisible();
      await expect(pageB.getByText(/disconnected/i)).toBeVisible();
    } finally {
      await Promise.all([ctxA.close(), ctxB.close()]);
    }
  });
});
