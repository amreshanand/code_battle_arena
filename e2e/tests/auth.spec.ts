import { expect, test } from '@playwright/test';

test.describe('Phase 1 Browser Audit: Auth & Responsive Layouts', () => {
  test('renders landing, login, signup without horizontal overflow or console errors', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    for (const path of ['/', '/login', '/signup']) {
      await page.goto(path);
      await page.waitForLoadState('networkidle');
      const overflow = await page.evaluate(() => {
        return (
          document.documentElement.scrollWidth >
          document.documentElement.clientWidth
        );
      });
      expect(overflow, `Horizontal overflow detected on ${path}`).toBe(false);
    }

    expect(errors).toEqual([]);
  });

  test('redirects unauthenticated /dashboard to /login, then completes signup, logout, and login', async ({
    page,
  }, testInfo) => {
    const isMobile = testInfo.project.name.includes('mobile');
    const suffix = `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    const username = `e2e_${suffix}`;
    const email = `e2e_${suffix}@example.com`;
    const password = 'Password123';

    // 1. Protected route redirects to /login
    await page.goto('/dashboard');
    await expect(page).toHaveURL(/\/login$/);

    // 2. Navigate to /signup and register
    await page.getByRole('link', { name: /create account/i }).click();
    await expect(page).toHaveURL(/\/signup$/);

    await page.locator('input[name="username"]').fill(username);
    await page.locator('input[name="email"]').fill(email);
    await page.locator('input[name="password"]').fill(password);
    await page.getByRole('button', { name: /create account/i }).click();

    // 3. Lands on /dashboard with real user info and no horizontal overflow
    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(
      page.getByRole('heading', { name: new RegExp(`Welcome, ${username}`, 'i') }),
    ).toBeVisible();
    await expect(page.getByText(/session active/i)).toBeVisible();

    const dashboardOverflow = await page.evaluate(() => {
      return (
        document.documentElement.scrollWidth >
        document.documentElement.clientWidth
      );
    });
    expect(dashboardOverflow).toBe(false);

    // 4. Reload persists session via HttpOnly cookie
    await page.reload();
    await expect(
      page.getByRole('heading', { name: new RegExp(`Welcome, ${username}`, 'i') }),
    ).toBeVisible();

    // 5. Sign out returns to landing and /dashboard redirects again
    if (isMobile) {
      await page.getByRole('button', { name: 'Open navigation menu' }).click();
      const drawer = page.getByRole('dialog', { name: 'Navigation menu' });
      await Promise.all([
        page.waitForResponse((res) => res.url().includes('/auth/logout')),
        drawer.getByRole('button', { name: /sign out/i }).click(),
      ]);
    } else {
      await Promise.all([
        page.waitForResponse((res) => res.url().includes('/auth/logout')),
        page.getByRole('button', { name: /sign out/i }).click(),
      ]);
    }
    await expect(page).toHaveURL(/\/$/);

    await page.goto('/dashboard');
    await expect(page).toHaveURL(/\/login$/);

    // 6. Sign back in
    await page.getByLabel(/email or username/i).fill(email);
    await page.getByLabel(/password/i).fill(password);
    await page.getByRole('button', { name: /^sign in$/i }).click();

    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(
      page.getByRole('heading', { name: new RegExp(`Welcome, ${username}`, 'i') }),
    ).toBeVisible();
  });
});
