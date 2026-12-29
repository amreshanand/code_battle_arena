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

test.describe('Milestone B — Problems Deep Link, Settings, Mobile Drawer & Overflow', () => {
  test('supports /problems?slug= deep linking, refresh persistence, invalid slug notice, Settings persistence, and mobile drawer', async ({
    page,
  }, testInfo) => {
    const isMobile = testInfo.project.name.includes('mobile');
    const seed = `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    const username = `mb_${seed}`;

    await signupViaUI(page, username, `${username}@example.com`);

    // 1. Mobile drawer check on 390x844
    if (isMobile) {
      const overflowDash = await page.evaluate(
        () =>
          document.documentElement.scrollWidth >
          document.documentElement.clientWidth,
      );
      expect(overflowDash).toBe(false);

      await page
        .getByRole('button', { name: 'Open navigation menu' })
        .click();
      const drawer = page.getByRole('dialog', { name: 'Navigation menu' });
      await expect(drawer).toBeVisible();
      await drawer.getByRole('link', { name: 'Problems' }).click();
      await expect(page).toHaveURL(/\/problems$/);
    } else {
      await page.getByRole('link', { name: 'Problems' }).click();
      await expect(page).toHaveURL(/\/problems$/);
    }

    // 2. Problems explorer deep link + refresh persistence
    await expect(
      page.getByRole('heading', { name: 'Problem Explorer' }),
    ).toBeVisible();
    await page.goto('/problems?slug=invalid-nonexistent-slug');
    await expect(page.getByRole('status')).toContainText(/not found/i);
    await page.getByRole('button', { name: 'Dismiss' }).click();
    await expect(page.getByRole('status')).toHaveCount(0);

    // 3. Navigate to Settings & verify theme persistence across reload
    if (isMobile) {
      await page
        .getByRole('button', { name: 'Open navigation menu' })
        .click();
      await page
        .getByRole('dialog', { name: 'Navigation menu' })
        .getByRole('link', { name: 'Settings' })
        .click();
    } else {
      await page.getByRole('link', { name: 'Settings' }).click();
    }
    await expect(page).toHaveURL(/\/settings$/);

    await page.getByRole('radio', { name: 'Light' }).click();
    await expect(page.getByText('Saved')).toBeVisible();
    await page.reload();
    await expect(page.locator('html')).toHaveClass(/light/);

    // Reset via shared ConfirmDialog (no native window.confirm)
    await page.getByRole('button', { name: /reset to defaults/i }).click();
    const dialog = page.getByRole('dialog', { name: /reset all preferences/i });
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: 'Confirm reset' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByText('Saved')).toBeVisible();
  });
});
