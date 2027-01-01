import { expect, test, type Page } from '@playwright/test'
import { readFileSync, readdirSync } from 'node:fs'

test.beforeEach(async ({ page }) => {
  page.on('pageerror', error => { throw error })
  await page.goto('./')
  await page.click('#narai')
  await expect(page.locator('#expression')).toBeFocused()
})

async function submit(page: Page, line: string) {
  const input = page.locator('#expression')
  await input.fill(line)
  await input.press('Enter')
  await expect(input).toBeEditable()
}

// Compare the prompt sequence and output verbatim, excluding the browser's
// input echo and welcome text. The web REPL exits to the editor on :quit.
const fixtures = 'nara/tests/repl/'
const read = (file: string) => readFileSync(fixtures + file, 'utf8')
for (const file of readdirSync(fixtures).filter(name => name.endsWith('.in'))) {
  test('narai pinned session — ' + file, async ({ page }) => {
    for (const line of read(file).trimEnd().split('\n')) {
      if (line === ':quit') break
      await submit(page, line)
    }
    const transcript = await page.locator('#transcript pre').evaluateAll(entries =>
      entries.slice(1).map((entry, i) => i % 2 ? entry.textContent : entry.firstChild!.textContent).join(''))
    expect(transcript).toBe(read(file.replace(/\.in$/, '.txt')).split('\n\n').slice(1).join('\n\n'))
  })
}

test('highlights input, echoed code and recalled commands while keeping output plain', async ({ page }) => {
  const input = page.locator('#expression')
  const preview = page.locator('.expression pre')
  const source = '  :type 42 dup +\n; <b>comment</b>'
  await input.fill(source)
  expect(await preview.textContent()).toBe(source)
  await expect(preview.locator('span')).toHaveText([':type', '42', 'dup', '+', '; <b>comment</b>'])
  await expect(preview.locator('span').first()).toHaveCSS('color', 'rgb(197, 161, 255)')
  await expect(preview.locator('span').last()).toHaveCSS('font-style', 'italic')
  await input.press('Enter')
  await expect(preview).toBeEmpty()
  const echo = page.locator('#transcript pre').nth(1)
  expect(await echo.textContent()).toBe('narai> ' + source)
  await expect(echo.getByText('42', { exact: true })).toHaveCSS('color', 'rgb(255, 181, 117)')
  await expect(page.locator('#transcript pre').last()).toHaveText('[int64]')
  await expect(page.locator('#transcript pre').last().locator('span')).toHaveCount(0)
  await input.press('ArrowUp')
  expect(await preview.textContent()).toBe(source)
  await input.press('Control+c')
  await expect(preview).toBeEmpty()
})

test('live stack, history, editor isolation, clear and reset', async ({ page }) => {
  const input = page.locator('#expression')
  const stack = page.locator('#stack td')
  await expect(page.locator('#editor')).toBeHidden()
  await expect(page.locator('#examples')).toBeHidden()
  await expect(page.locator('#run')).toBeHidden()
  await submit(page, 'func square int64 : int64 in\n dup *\nend')
  await submit(page, "5 square 'x'")
  await expect(stack).toHaveText(['1', 'char', "'x'", '0', 'int64', '25'])
  await submit(page, ':type drop')
  await submit(page, 'drop 0 /')
  await expect(stack).toHaveText(['1', 'char', "'x'", '0', 'int64', '25'])
  await input.fill('draft')
  await input.press('ArrowUp')
  await expect(input).toHaveValue('drop 0 /')
  await input.press('ArrowDown')
  await expect(input).toHaveValue('draft')
  await page.click('#interpreter')
  await page.click('#run')
  await expect(page.locator('#stdout')).toHaveText('25')
  await page.click('#narai')
  await expect(input).toHaveValue('draft')
  await page.click('#clear-console')
  await expect(page.locator('#transcript')).toBeEmpty()
  await submit(page, 'drop square')
  await expect(stack).toHaveText(['0', 'int64', '625'])
  await page.click('#reset')
  await expect(stack).toHaveCount(0)
  await submit(page, '1 square')
  await expect(page.locator('#transcript')).toContainText('undefined symbol')
  await submit(page, ':q')
  await expect(page.locator('#editor')).toBeVisible()
})

test('Stop retains the previous session on a narrow screen', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 })
  await submit(page, '42')
  await page.locator('#repl-status').evaluate(status => {
    const observer = new MutationObserver(() => {
      if (status.textContent === 'Running') {
        observer.disconnect()
        document.querySelector<HTMLButtonElement>('#stop')!.click()
      }
    })
    observer.observe(status, { childList: true })
  })
  await submit(page, 'drop 7 while 1 do end')
  await expect(page.locator('#transcript')).toContainText('interrupted')
  await submit(page, '1 +')
  await expect(page.locator('#stack td')).toHaveText(['0', 'int64', '43'])
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(375)
})

test('narai handles output limits and rejected input without losing the stack', async ({ page }) => {
  const log = page.locator('#transcript')
  await submit(page, 'include "stdio.nara"\n42')
  await submit(page, 'drop declare buf char 65536\nwhile 1 do 1 buf 65536 sys_write drop end')
  await expect(log).toContainText('Combined output exceeded 1 MiB')
  await page.click('#clear-console')
  await submit(page, ':load main.nara')
  await expect(log).toContainText('unknown command')
  await submit(page, '1 +')
  await expect(page.locator('#stack td')).toHaveText(['0', 'int64', '43'])
})
