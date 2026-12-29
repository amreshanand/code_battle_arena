import { execFileSync } from 'node:child_process';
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

test.describe('Phase 5 Admin Panel E2E', () => {
  test('blocks regular user from /admin, allows promoted admin to manage problems, users, matches, and audit logs', async ({
    browser,
  }, testInfo) => {
    const isMobile = testInfo.project.name.includes('mobile');
    const viewport = isMobile
      ? { width: 390, height: 844 }
      : { width: 1280, height: 800 };

    const seed = `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    const regularUser = `usr_${seed}`;
    const adminUser = `adm_${seed}`;

    const ctxUser = await browser.newContext({ viewport });
    const ctxAdmin = await browser.newContext({ viewport });
    const pageUser = await ctxUser.newPage();
    const pageAdmin = await ctxAdmin.newPage();

    try {
      await Promise.all([
        signupViaUI(pageUser, regularUser, `${regularUser}@example.com`),
        signupViaUI(pageAdmin, adminUser, `${adminUser}@example.com`),
      ]);

      // 1. Regular user sees no Admin link and gets redirected from /admin
      await expect(pageUser.getByRole('link', { name: /^admin$/i })).toHaveCount(0);
      await pageUser.goto('/admin');
      await expect(pageUser).toHaveURL(/\/dashboard$/);
      const userAdminStatus = await pageUser.evaluate(async () => {
        const res = await fetch('/api/admin/overview', { credentials: 'include' });
        return res.status;
      });
      expect(userAdminStatus).toBe(403);

      // 2. Promote adminUser in local dev DB (safe, targeted single row)
      const rawDbUrl =
        process.env['E2E_DATABASE_URL'] ??
        `postgresql://${process.env['USER']}@localhost:5432/code_battle_arena_dev`;
      const psqlUrl = new URL(rawDbUrl);
      psqlUrl.searchParams.delete('schema');
      execFileSync('psql', [
        psqlUrl.toString(),
        '-v',
        'ON_ERROR_STOP=1',
        '-c',
        `UPDATE "User" SET "role" = 'ADMIN' WHERE "username" = '${adminUser}';`,
      ]);

      // Reload admin session so role updates in AuthContext
      await pageAdmin.reload();
      if (isMobile) {
        await pageAdmin
          .getByRole('button', { name: 'Open navigation menu' })
          .click();
        const drawer = pageAdmin.getByRole('dialog', {
          name: 'Navigation menu',
        });
        await expect(
          drawer.getByRole('link', { name: /^admin$/i }),
        ).toBeVisible();
        await drawer.getByRole('link', { name: /^admin$/i }).click();
      } else {
        await expect(
          pageAdmin.getByRole('link', { name: /^admin$/i }),
        ).toBeVisible();
        await pageAdmin.getByRole('link', { name: /^admin$/i }).click();
      }
      await expect(pageAdmin).toHaveURL(/\/admin$/);

      // 3. Overview renders with real DB counts + zero horizontal overflow
      await expect(
        pageAdmin.getByRole('heading', { name: /platform control panel/i }),
      ).toBeVisible();
      await expect(pageAdmin.getByText(/total users/i)).toBeVisible();
      const overflowOverview = await pageAdmin.evaluate(
        () =>
          document.documentElement.scrollWidth >
          document.documentElement.clientWidth,
      );
      expect(overflowOverview).toBe(false);

      // 4. Problems tab shows seeded problems and loads test cases
      await pageAdmin.getByRole('tab', { name: /problems/i }).click();
      await expect(pageAdmin.getByText(/problem bank/i)).toBeVisible();
      await expect(pageAdmin.getByText(/sum of even squares/i)).toBeVisible();
      await pageAdmin.getByRole('button', { name: /^sum of even squares/i }).click();
      await expect(pageAdmin.getByText(/HIDDEN/i).first()).toBeVisible();

      // 5. Users tab finds the regular user
      await pageAdmin.getByRole('tab', { name: /users/i }).click();
      await pageAdmin
        .getByPlaceholder(/search username or email/i)
        .fill(regularUser);
      await pageAdmin.getByRole('button', { name: /^search$/i }).click();
      await expect(pageAdmin.getByText(regularUser, { exact: true })).toBeVisible();

      // 6. Matches & Audit Log tabs render cleanly
      await pageAdmin.getByRole('tab', { name: /matches/i }).click();
      await expect(
        pageAdmin.getByLabel(/filter matches by status/i),
      ).toBeVisible();
      await pageAdmin.getByRole('tab', { name: /audit log/i }).click();
      await expect(
        pageAdmin.getByRole('tab', { name: /audit log/i }),
      ).toHaveAttribute('aria-selected', 'true');
    } finally {
      await Promise.all([ctxUser.close(), ctxAdmin.close()]);
    }
  });
});
