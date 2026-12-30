import { expect, test } from "@playwright/test"

import { expectAccessible, waitForIsland } from "./helpers"

test("mobile navigation opens in a sheet", async ({ page }) => {
  await page.goto("/")
  await expect(page.getByRole("navigation", { name: "Languages" })).toBeHidden()
  await waitForIsland(page, "MobileNav")
  await page.getByRole("button", { name: "Open navigation" }).click()
  const sheet = page.getByRole("dialog", { name: "CodesHub" })
  await expect(sheet).toBeVisible()
  await expect(sheet.getByRole("link", { name: /Python/ })).toBeVisible()
  await expectAccessible(page)
  await page.keyboard.press("Escape")
  await expect(sheet).toBeHidden()
})

test("mobile home page is accessible", async ({ page }) => {
  await page.goto("/")
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible()
  await expectAccessible(page)
})

test("mobile snippet page fits the viewport", async ({ page }) => {
  await page.goto("/python/matrix-py/")
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  expect(overflow).toBeLessThanOrEqual(0)
})
