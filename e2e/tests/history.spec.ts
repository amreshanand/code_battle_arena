import { expect, test } from '@playwright/test';

test.describe('Phase 4 M1 — Dashboard, History & Profile E2E', () => {
  test('navigates Dashboard -> History -> Profile with real data and zero horizontal overflow', async ({
    browser,
  }, testInfo) => {
    const isMobile = testInfo.project.name.includes('mobile');
    const viewport = isMobile
      ? { width: 390, height: 844 }
      : { width: 1280, height: 800 };

    const seed = `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    const username = `p4_u_${seed}`;

    const ctx = await browser.newContext({ viewport });
    const page = await ctx.newPage();

    try {
      await page.goto('/signup');
      await page.locator('input[name="username"]').fill(username);
      await page.locator('input[name="email"]').fill(`${username}@example.com`);
      await page.locator('input[name="password"]').fill('Password123');
      await page.getByRole('button', { name: /create account/i }).click();
      await expect(page).toHaveURL(/\/dashboard$/);

      // Empty dashboard state + zero overflow
      await expect(page.getByText(/no matches yet/i)).toBeVisible();
      const dashOverflow = await page.evaluate(
        () =>
          document.documentElement.scrollWidth >
          document.documentElement.clientWidth,
      );
      expect(dashOverflow).toBe(false);

      // Create a room so history has 1 real row
      await page.getByRole('link', { name: /create room/i }).click();
      await page.getByRole('button', { name: /create private room/i }).click();
      await expect(page).toHaveURL(/\/rooms\/(?!create$|join$)[a-z0-9]+$/i);

      // Navigate to History
      await page.goto('/history');
      await expect(
        page.getByRole('heading', { name: /match history/i }),
      ).toBeVisible();
      await expect(page.getByText(/1 match recorded/i)).toBeVisible();
      const histOverflow = await page.evaluate(
        () =>
          document.documentElement.scrollWidth >
          document.documentElement.clientWidth,
      );
      expect(histOverflow).toBe(false);

      // Navigate to Profile
      await page.goto('/profile');
      await expect(
        page.getByRole('heading', { name: username }),
      ).toBeVisible();
      await expect(
        page.getByRole('heading', { name: /lifetime statistics/i }),
      ).toBeVisible();
      const profOverflow = await page.evaluate(
        () =>
          document.documentElement.scrollWidth >
          document.documentElement.clientWidth,
      );
      expect(profOverflow).toBe(false);
    } finally {
      await ctx.close();
    }
  });
});
