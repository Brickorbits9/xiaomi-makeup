/**
 * Reproducible LOCAL DEMO browser checks. Never run against a cloud/public origin.
 * Each browser uses an isolated disposable context; no user browser/profile is opened.
 * Usage: node scripts/browser-smoke.mjs --browser edge
 *        node scripts/browser-smoke.mjs --browser firefox --base-url http://127.0.0.1:8791/
 * Requirements: pnpm build:web:demo, node scripts/preview-web.mjs --demo (separate terminal),
 * and Playwright with the selected browser installed. This script only changes local demo data.
 */
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { existsSync } from 'node:fs'
import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const arg = name => { const i = process.argv.indexOf(name); return i < 0 ? undefined : process.argv[i + 1] }
const base = new URL(arg('--base-url') || 'http://127.0.0.1:8791/')
assert(['127.0.0.1', 'localhost', '[::1]'].includes(base.hostname), 'Only a localhost DEMO origin is permitted.')
assert(base.protocol === 'http:', 'Use the supplied local HTTP demo preview.')
const engine = arg('--browser') || (existsSync('/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge') ? 'edge' : 'chromium')
assert(['edge', 'chromium', 'webkit', 'firefox'].includes(engine), 'Supported browsers: edge/chromium/webkit/firefox')
const output = resolve(root, arg('--out') || `docs/web/browser-smoke-${engine}`)
assert(output.startsWith(resolve(root, '..') + sep), 'Test output must remain within the unified Git delivery directory.')
await mkdir(output, { recursive: true })
const require = createRequire(import.meta.url)
let playwright
try { playwright = require('playwright') }
catch {
  const bundled = '/Users/brickchen/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright'
  if (!existsSync(bundled)) throw new Error('Install Playwright from the official npm registry, then install your chosen browser. See docs/web/浏览器复测.md.')
  playwright = require(bundled)
}
const launchOptions = { headless: true }
if (engine === 'edge') launchOptions.executablePath = '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge'
const browser = await playwright[engine === 'edge' ? 'chromium' : engine].launch(launchOptions)
const results = { mode: 'local-demo-only', browser: engine, executionDate: new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai' }).format(new Date()), startedAt: new Date().toISOString(), tests: [], diagnostics: [], limitation: 'Does not validate cloud authentication, real SMS, cloud permission enforcement, actual WeChat communication, camera hardware or public deployment.' }
const route = path => `${base.href.replace(/\/$/, '')}/#${path}`
const dateInShanghai = deltaDays => { const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date(Date.now() + deltaDays * 86400000)); return ['year', 'month', 'day'].map(type => parts.find(part => part.type === type).value).join('-') }
const observe = page => {
  page.on('pageerror', error => results.diagnostics.push({ type: 'pageerror', url: page.url(), message: error.message }))
  page.on('console', message => { if (message.type() === 'error') results.diagnostics.push({ type: 'console.error', url: page.url(), message: message.text() }) })
  page.on('requestfailed', request => results.diagnostics.push({ type: 'requestfailed', url: request.url(), message: request.failure()?.errorText }))
}
async function bodyContains(page, text) { await page.getByText(text, { exact: false }).first().waitFor({ state: 'visible', timeout: 12000 }) }
async function navigate(page, path, visibleText) {
  await page.goto(route(path), { waitUntil: 'domcontentloaded' })
  // Direct-entry checks reload to avoid reusing a uni-app page instance after hash-query changes.
  await page.reload({ waitUntil: 'domcontentloaded' })
  if (visibleText) await bodyContains(page, visibleText)
}
async function visibleTextClick(page, text) { await page.getByText(text, { exact: true }).filter({ visible: true }).first().click() }
async function screenshot(page, filename) {
  await page.screenshot({ path: resolve(output, filename), fullPage: true, animations: 'disabled' })
  const measurements = await page.evaluate(() => {
    const viewport = document.documentElement.clientWidth
    return { viewport, pageWidth: document.documentElement.scrollWidth, bodyWidth: document.body.scrollWidth,
      smallTargets: [...document.querySelectorAll('button,uni-button,[role="button"],[role="checkbox"],input,textarea')]
        .filter(el => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden' })
        .map(el => ({ label: el.getAttribute('aria-label') || el.textContent?.trim().slice(0, 40), width: Math.round(el.getBoundingClientRect().width), height: Math.round(el.getBoundingClientRect().height) }))
        .filter(el => el.height < 44 || (el.width < 44 && el.label)) }
  })
  results.diagnostics.push({ type: 'layout', url: page.url(), screenshot: filename, ...measurements })
  assert(measurements.pageWidth <= measurements.viewport + 1 && measurements.bodyWidth <= measurements.viewport + 1, `Horizontal overflow: ${filename}`)
}
async function test(name, action) {
  if (arg('--only') && !name.includes(arg('--only'))) return
  try { await action(); results.tests.push({ name, status: 'passed' }) }
  catch (error) { results.tests.push({ name, status: 'failed', error: error.stack || error.message }); console.error(`${name}: ${error.message}`) }
}
async function demoLogin(page, role) {
  await navigate(page, '/pages/account/login', '选择你的客户端')
  await bodyContains(page, '独立演示')
  if (role === 'admin') await visibleTextClick(page, '体验管理后台')
  else { await page.locator('.web-client-choice').filter({ hasText: role === 'artist' ? '化妆师端' : '消费者端' }).click(); await visibleTextClick(page, role === 'artist' ? '体验化妆师端' : '体验消费者端') }
  await page.waitForURL(url => !url.hash.startsWith('#/pages/account/login'), { timeout: 12000 })
}
async function switchAccount(page) {
  await navigate(page, '/pages/account/login', '你的账户')
  await visibleTextClick(page, '切换账号')
  await bodyContains(page, '选择你的客户端')
}
async function modalConfirm(page) { await page.locator('.uni-modal__btn_primary').filter({ visible: true }).last().click() }

try {
  for (const [width, height] of [[320, 740], [390, 844], [768, 1024], [1440, 1000]]) {
    await test(`responsive-${width}`, async () => {
      const context = await browser.newContext({ viewport: { width, height }, locale: 'zh-CN', timezoneId: 'Asia/Shanghai', acceptDownloads: true })
      const page = await context.newPage(); observe(page)
      try {
        await navigate(page, '/pages/home/index', '这次妆造，先说需求')
        await bodyContains(page, '中山大学（珠海校区）')
        await screenshot(page, `${width}-01-home.png`)
        await visibleTextClick(page, '校园约妆与透明化妆间计划')
        await bodyContains(page, '筹备中'); await screenshot(page, `${width}-01b-campus.png`)
        await navigate(page, '/pages/home/index', '这次妆造，先说需求')
        await page.locator('.home-action').first().click()
        await bodyContains(page, '必须先注册才能使用')
        await screenshot(page, `${width}-02-guest-gate.png`)
        await visibleTextClick(page, '去注册')
        await bodyContains(page, '选择你的客户端')
        await screenshot(page, `${width}-03-login.png`)
        await demoLogin(page, 'consumer')
        await navigate(page, '/pages/works/index', '妆造画册'); await screenshot(page, `${width}-04-discover.png`)
        await navigate(page, '/pages/publish/index', '为喜欢的妆造'); await screenshot(page, `${width}-05-workbench.png`)
        await navigate(page, '/pages/profile/index', '我的预约'); await screenshot(page, `${width}-06-profile.png`)
        await navigate(page, '/pages/admin/operations', '需要管理团队权限'); await screenshot(page, `${width}-07-admin-denied.png`)
        await switchAccount(page); await demoLogin(page, 'artist')
        await navigate(page, '/pages/workspace/index', '安排好每一次'); await screenshot(page, `${width}-08-artist.png`)
        await navigate(page, '/pages/workspace/calendar', '我的档期'); await screenshot(page, `${width}-09-calendar.png`)
        await switchAccount(page); await demoLogin(page, 'admin')
        await navigate(page, '/pages/admin/operations', '审核与活动'); await screenshot(page, `${width}-10-admin.png`)
        await page.locator('.segment-tabs').getByText('账户治理', { exact: true }).click()
        await bodyContains(page, '搜索昵称、账户编号或脱敏号码').catch(() => page.locator('input').first().waitFor({ state: 'visible' }))
        await screenshot(page, `${width}-11-admin-users.png`)
      } catch (error) { await page.screenshot({ path: resolve(output, `${width}-failure.png`), fullPage: true }).catch(() => {}); throw error }
      finally { await context.close() }
    })
  }
  await test('campus-area-order-and-availability', async () => {
    const expected = ['中山大学（珠海校区）', '华南师范大学（广州大学城校区）', '中山大学（广州校区南校园）', '中山大学（广州校区北校园）', '中山大学（深圳校区）']
    for (const width of [320, 390, 1440]) {
      const context = await browser.newContext({ viewport: { width, height: width === 320 ? 640 : 844 }, locale: 'zh-CN', timezoneId: 'Asia/Shanghai' })
      const page = await context.newPage(); observe(page)
      try {
        await demoLogin(page, 'consumer')
        await navigate(page, '/pages/home/index', '中山大学（珠海校区）')
        await page.locator('.header__area').click()
        const sheet = page.locator('.campus-picker__sheet')
        await sheet.waitFor({ state: 'visible' })
        assert.deepEqual(await sheet.locator('.campus-option__name').allTextContents(), expected, 'All five campuses must retain the requested order')
        assert.equal(await sheet.locator('.campus-option--disabled').count(), 3, 'Exactly the last three campuses must be disabled')
        for (const name of expected.slice(2)) {
          const closed = sheet.locator('.campus-option--disabled').filter({ hasText: name })
          assert.equal(await closed.getAttribute('aria-disabled'), 'true')
          await closed.click({ force: true })
          await sheet.waitFor({ state: 'visible' })
          assert((await page.locator('.header__area').textContent()).includes('中大珠海'), 'Clicking a closed campus cannot change the selected area')
        }
        await screenshot(page, `areas-${width}-01-selector.png`)
        await sheet.locator('.campus-picker__cancel').click()
        await sheet.waitFor({ state: 'hidden' })
        await page.locator('.header__area').click()
        await sheet.waitFor({ state: 'visible' })
        await sheet.locator('.campus-option').filter({ hasText: expected[1] }).click()
        await sheet.waitFor({ state: 'hidden' })
        await bodyContains(page, '华南师范大学（广州大学城校区）')
        assert((await page.locator('.header__area').textContent()).includes('华师大学城'))
        await screenshot(page, `areas-${width}-02-scnu-selected.png`)
        await page.locator('.home-action').filter({ hasText: '找化妆师' }).click()
        await bodyContains(page, '妆造画册')
        await bodyContains(page, '没有找到符合条件的化妆师')
        await screenshot(page, `areas-${width}-03-scnu-empty.png`)
      } catch (error) { await page.screenshot({ path: resolve(output, `areas-${width}-failure.png`), fullPage: true }).catch(() => {}); throw error }
      finally { await context.close() }
    }
  })
  await test('campus-gender-required-and-service-scope', async () => {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'zh-CN', timezoneId: 'Asia/Shanghai' })
    const page = await context.newPage(); observe(page)
    try {
      await demoLogin(page, 'consumer')
      await navigate(page, '/pages/profile/index', '我的预约')
      await bodyContains(page, '预约与接约前需补充性别')
      await visibleTextClick(page, '编辑资料')
      assert.equal(await page.locator('.gender-options [aria-pressed="true"]').count(), 0, 'Gender must not be preselected')
      await visibleTextClick(page, '保存资料'); await bodyContains(page, '请选择本人性别后保存')
      await page.locator('.gender-options').getByText('男', { exact: true }).click()
      await visibleTextClick(page, '保存资料')
      await page.locator('.personal-profile-sheet').waitFor({ state: 'hidden' })
      await navigate(page, '/pages/match/index', '找个合适的方案')
      await page.locator('textarea[aria-label="妆造需求，最多500字"]').fill('中山大学珠海校区，写真拍摄，1人，每人预算800元')
      await visibleTextClick(page, '整理需求')
      await visibleTextClick(page, '确认需求，查看方案')
      await page.locator('.candidate').first().waitFor({ state: 'visible' })
      const candidates = await page.locator('.candidate').allTextContents()
      assert(candidates[0].includes('同性化妆师优先推荐'), 'A suitable same-gender candidate must rank first')
      assert(!candidates.some(text => text.includes('桃子妆造')), 'A same-gender-only female artist must not be recommended to this male consumer')
      await screenshot(page, 'policy-00-same-gender-first.png')
      await navigate(page, '/pages/booking/create?artistId=artist-peach', '确认这次预约')
      await bodyContains(page, '该化妆师目前仅接同性预约')
      await screenshot(page, 'policy-01-cross-gender-denied.png')
      await navigate(page, '/pages/booking/create?artistId=artist-bridal', '确认这次预约')
      await bodyContains(page, '愿意服务所有消费者')
      assert(!await page.getByText('该化妆师目前仅接同性预约', { exact: false }).count(), 'All-consumer artist must remain selectable')
      await screenshot(page, 'policy-02-all-consumers.png')
      await switchAccount(page); await demoLogin(page, 'artist')
      await navigate(page, '/pages/publisher/apply', '服务与定价')
      await visibleTextClick(page, '服务与定价')
      await bodyContains(page, '仅接同性消费者')
      await bodyContains(page, '愿意服务所有消费者')
      await screenshot(page, 'policy-03-artist-service-scope.png')
    } catch (error) { await page.screenshot({ path: resolve(output, 'policy-failure.png'), fullPage: true }); throw error } finally { await context.close() }
  })
  await test('demo-browse-contact-book-accept-calendar-review-campaign', async () => {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'zh-CN', timezoneId: 'Asia/Shanghai', acceptDownloads: true })
    const page = await context.newPage(); observe(page)
    try {
      await demoLogin(page, 'consumer')
      await navigate(page, '/pages/profile/index', '我的预约')
      await visibleTextClick(page, '编辑资料')
      await page.locator('.gender-options').getByText('女', { exact: true }).click()
      await screenshot(page, 'flow-00-self-reported-gender.png')
      await visibleTextClick(page, '保存资料')
      await page.locator('.personal-profile-sheet').waitFor({ state: 'hidden' })
      await navigate(page, '/pages/works/index', '妆造画册')
      await page.getByRole('button', { name: '查看清透桃色日常妆', exact: true }).click()
      await bodyContains(page, '清透桃色日常妆')
      await visibleTextClick(page, '复制微信号')
      if (await page.locator('.uni-modal__btn_primary').filter({ visible: true }).count()) await modalConfirm(page)
      await bodyContains(page, '聊好了，回来预约')
      await page.locator('.booking-entry uni-button').filter({ hasText: '回来预约' }).click()
      await bodyContains(page, '确认这次预约')
      const date = dateInShanghai(7)
      const month = date.slice(0, 7)
      for (let n = 0; n < 6 && !await page.locator(`[aria-label="${date}"]`).count(); n++) await page.getByRole('button', { name: '下个月', exact: true }).click()
      await page.locator(`[aria-label="${date}"]`).click()
      await page.locator('input[aria-label="预约称呼"]').fill('网页演示验收')
      await page.locator('input[aria-label="约定地点"]').fill('中山大学珠海校区允许妆造的演示公共场所')
      await page.locator('.consent-row').first().click()
      await visibleTextClick(page, '提交预约申请')
      await bodyContains(page, '预约申请已送达'); await screenshot(page, 'flow-01-booking-sent.png')
      await visibleTextClick(page, '查看我的预约')
      await bodyContains(page, '待化妆师确认'); await screenshot(page, 'flow-02-consumer-record.png')
      await switchAccount(page); await demoLogin(page, 'artist')
      await navigate(page, '/pages/workspace/index', '网页演示验收')
      await visibleTextClick(page, '接受预约'); await bodyContains(page, '确认接受预约'); await modalConfirm(page)
      await bodyContains(page, '已确认'); await screenshot(page, 'flow-03-artist-accepted.png')
      const downloadPromise = page.waitForEvent('download')
      await visibleTextClick(page, '加入日历提醒')
      const download = await downloadPromise
      assert(download.suggestedFilename().endsWith('.ics'), 'Calendar export must be an ICS file')
      await download.saveAs(resolve(output, 'demo-confirmed-booking.ics'))
      await bodyContains(page, '添加日历提醒'); await modalConfirm(page)
      await visibleTextClick(page, '档期日历')
      await bodyContains(page, '我的档期')
      for (let n = 0; n < 6 && !await page.locator(`[aria-label^="${date}"]`).count(); n++) await page.getByRole('button', { name: '下个月', exact: true }).click()
      await page.locator(`[aria-label^="${date}"]`).click()
      await bodyContains(page, '网页演示验收'); await screenshot(page, `flow-04-calendar-${month}.png`)
      await switchAccount(page); await demoLogin(page, 'admin')
      await navigate(page, '/pages/admin/index', '待审核发布者（演示）')
      const profile = page.locator('.review-card').filter({ hasText: '待审核发布者（演示）' })
      await profile.getByText('通过', { exact: true }).click(); await bodyContains(page, '通过资料'); await modalConfirm(page)
      await profile.waitFor({ state: 'hidden' }); await screenshot(page, 'flow-05-profile-reviewed.png')
      await navigate(page, '/pages/admin/operations?tab=campaigns', '活动资源调配')
      await page.locator('.campaign-toolbar').getByText('创建活动', { exact: true }).click()
      await page.locator('input[aria-label="活动标题"]').fill('网页演示验收活动')
      await page.locator('input[aria-label="活动计划人数"]').fill('8')
      await page.locator('textarea[aria-label="活动说明"]').fill('本机演示活动，测试审核与资源邀请，不代表真实活动。')
      await page.locator('.campaign-editor uni-picker').nth(0).click()
      await page.locator('.uni-picker-action-confirm').filter({ visible: true }).click()
      await visibleTextClick(page, '选择邀请对象')
      await page.locator('.assignment-options').getByText('桃子妆造（演示）', { exact: true }).click()
      await page.locator('.campaign-editor .chips').getByText('已发布', { exact: true }).click()
      await visibleTextClick(page, '保存活动')
      await page.locator('.campaign-card').filter({ hasText: '网页演示验收活动' }).waitFor({ state: 'visible' })
      await screenshot(page, 'flow-06-campaign-published.png')
      await page.locator('.campaign-card').filter({ hasText: '网页演示验收活动' }).getByText('查看公开页', { exact: true }).click()
      await bodyContains(page, '网页演示验收活动'); await screenshot(page, 'flow-07-public-campaign.png')
    } catch (error) { await page.screenshot({ path: resolve(output, 'flow-failure.png'), fullPage: true }).catch(() => {}); throw error }
    finally { await context.close() }
  })
} finally {
  await browser.close()
  results.finishedAt = new Date().toISOString()
  results.status = results.tests.some(test => test.status !== 'passed') || results.diagnostics.some(item => item.type === 'pageerror') ? 'failed' : 'passed'
  await writeFile(resolve(output, 'results.json'), JSON.stringify(results, null, 2) + '\n')
}
console.log(`${results.status}: ${results.tests.filter(test => test.status === 'passed').length}/${results.tests.length} local demo tests; report ${output}/results.json`)
if (results.status !== 'passed') process.exitCode = 1
