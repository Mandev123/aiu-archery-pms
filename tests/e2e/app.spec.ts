import { expect, test } from '@playwright/test';

test.describe('AIU-PMS End-to-End Flows', () => {
  test('opens directly on login page with institutional branding and authenticates Admin & Supervisor', async ({
    page,
  }) => {
    await page.goto('/');
    await expect(page).toHaveURL(/\/login/);

    await expect(page.getByText('All India Inter-University Archery Championship')).toBeVisible();
    await expect(page.getByAltText('Tezpur University Official Emblem')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Create Account' })).toBeVisible();

    // Admin sign-in (seeded development credentials)
    await page.fill('#login-email', 'admin.dev@aiu-pms.local');
    await page.fill('#login-password', 'DevAdmin@2026!');
    await page.click('button[type="submit"]');

    await expect(page).toHaveURL(/\/admin\/dashboard/);
    await expect(page.getByText('Championship Control Dashboard')).toBeVisible();

    // Logout and test Supervisor login
    await page.getByRole('button', { name: 'Logout' }).click();
    await expect(page).toHaveURL(/\/login/);

    await page.fill('#login-email', 'supervisor.tezu@aiu-pms.local');
    await page.fill('#login-password', 'DevSupervisor@2026!');
    await page.click('button[type="submit"]');

    await expect(page).toHaveURL(/\/supervisor\/dashboard/);
    await expect(page.getByText('University Supervisor Portal')).toBeVisible();
  });
});
