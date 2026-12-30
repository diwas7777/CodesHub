import { expect, test } from "@playwright/test"

import { expectAccessible } from "./helpers"

test("mobile navigation opens in a sheet", async ({ page }) => {
  await page.goto("/")
  await expect(page.getByRole("navigation", { name: "Main" })).toBeHidden()
  await page.getByRole("button", { name: "Open navigation" }).click()
  const sheet = page.getByRole("dialog", { name: "CodesHub" })
  await expect(sheet).toBeVisible()
  await expect(sheet.getByRole("link", { name: /Python/ })).toBeVisible()
  await expect(sheet.getByRole("link", { name: /Python/ }).locator("img")).toBeVisible()
  await expect(sheet.getByRole("link", { name: "Topics" })).toHaveAttribute("href", "/topics/")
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
  await page.goto("/python/math/matrix-py/")
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  expect(overflow).toBeLessThanOrEqual(0)
})
