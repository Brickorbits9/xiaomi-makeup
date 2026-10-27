import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { existsSync } from 'node:fs'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const require = createRequire(import.meta.url)
let playwright
try
{
  playwright = require('playwright')
}
catch
{
  playwright = require('/Users/brickchen/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright')
}
const { chromium } = playwright
const baseUrl = process.env.DEMAND_SMOKE_URL || 'http://127.0.0.1:8811/'
assert(['localhost', '127.0.0.1'].includes(new URL(baseUrl).hostname))
const scriptRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const repositoryRoot = resolve(scriptRoot, '..')
const appVersion = `v${JSON.parse(await readFile(resolve(scriptRoot, 'package.json'), 'utf8')).version}`
const outputIndex = process.argv.indexOf('--out')
assert(outputIndex < 0 || process.argv[outputIndex + 1], '--out 需要指定桌面中的验收文件夹')
const outputPath = resolve(outputIndex >= 0 ? process.argv[outputIndex + 1] : resolve(repositoryRoot, '小咪约妆_检测记录/法律协议验收_20261020/demand-fee-browser'))
assert(outputPath.startsWith(repositoryRoot + sep), '验收输出必须保存在当前桌面项目目录中')
await mkdir(outputPath, { recursive: true })
const browserPath = '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge'
const browser = await chromium.launch({ headless: true, ...(existsSync(browserPath) ? { executablePath: browserPath } : {}) })
const context = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'zh-CN', timezoneId: 'Asia/Shanghai' })
const page = await context.newPage()
const errors = []
page.on('pageerror', error => errors.push(error.message))
const results = { mode: 'local-demo-only', appVersion, executionDate: new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai' }).format(new Date()), startedAt: new Date().toISOString(), tests: [], errors }

async function clickText(text)
{
  await page.getByText(text, { exact: true }).filter({ visible: true }).first().click()
}

async function waitText(text)
{
  await page.getByText(text, { exact: false }).filter({ visible: true }).first().waitFor({ timeout: 12000 })
}

async function assertDemandScene(container)
{
  const header = await container.locator(':scope > *').nth(1).innerText()
  assert(header.includes('毕业照'))
  assert(!header.includes('日常'))
}

async function navigate(path)
{
  await page.goto(`${baseUrl}#${path}`, { waitUntil: 'domcontentloaded' })
  await page.reload({ waitUntil: 'domcontentloaded' })
}

try
{
  await navigate('/pages/account/login')
  await waitText('选择你的客户端')
  await page.locator('.web-client-choice').filter({ hasText: '消费者端' }).click()
  const loginConsent = page.getByRole('checkbox', { name: '确认年满18周岁并同意隐私说明', exact: true })
  await loginConsent.waitFor({ state: 'visible' })
  assert.equal(await loginConsent.getAttribute('aria-checked'), 'false')
  await loginConsent.click()
  assert.equal(await loginConsent.getAttribute('aria-checked'), 'true')
  await clickText('体验消费者端')
  await page.waitForURL(url => !url.hash.startsWith('#/pages/account/login'))
  await navigate('/pages/match/index')
  await waitText('找个合适的方案')
  await clickText('去填写')
  await page.locator('.gender-options').getByText('女', { exact: true }).click()
  await clickText('保存资料')
  await page.locator('.personal-profile-sheet').waitFor({ state: 'hidden' })
  await page.getByText('个人资料已保存', { exact: true }).waitFor({ state: 'hidden' })
  const date = new Date(Date.now() + 8 * 3600000 + 7 * 86400000).toISOString().slice(0, 10)
  const demandText = `中山大学珠海校区，${date}毕业照，1人，每人预算500元，日常妆，11:30前完成，白色服装`
  await page.locator('textarea[aria-label="妆造需求，最多500字"]').fill(demandText)
  await clickText('整理需求')
  await clickText('确认需求，查看方案')
  await page.locator('.candidate').first().waitFor({ state: 'visible' })
  await page.locator('.schedule-draft').waitFor({ state: 'visible' })
  const confirmedScene = await page.locator('.demand-summary').locator(':scope > *').first().locator(':scope > *').first().innerText()
  assert(confirmedScene.includes('毕业照'))
  assert(!confirmedScene.includes('日常'))
  await page.screenshot({ path: resolve(outputPath, '01-confirmed-match.png'), fullPage: true })
  const draftButton = page.locator('.draft-assignments uni-button').first()
  const hasDraft = await draftButton.count() > 0
  const firstAssignmentText = hasDraft ? await page.locator('.draft-assignments').first().innerText() : ''
  if (hasDraft) await draftButton.click()
  else await page.locator('.candidate').first().getByText('查看资料并联系', { exact: true }).click()
  await waitText('化妆师主页')
  await page.locator('.confirmed-demand').waitFor({ state: 'visible' })
  await assertDemandScene(page.locator('.confirmed-demand'))
  assert((await page.locator('.confirmed-demand').innerText()).includes(date))
  assert((await page.locator('.confirmed-demand').innerText()).includes('500'))
  const artistUrl = new URL(page.url().replace('/#/', '/'))
  assert(artistUrl.searchParams.has('serviceId'))
  assert(artistUrl.searchParams.has('demandToken'))
  assert(!page.url().includes('白色服装'))
  await page.screenshot({ path: resolve(outputPath, '02-artist-service.png'), fullPage: true })
  await clickText('聊好后预约')
  await waitText('确认这次预约')
  assert.equal(await page.locator('input[aria-label="服务人数"]').inputValue(), '1')
  await assertDemandScene(page.locator('.confirmed-demand'))
  assert((await page.locator('.confirmed-demand').innerText()).includes(date))
  assert((await page.locator('.confirmed-demand').innerText()).includes('11:30'))
  assert((await page.locator('.confirmed-demand').innerText()).includes('日常妆'))
  assert((await page.locator('textarea[aria-label="预约准备备注"]').inputValue()).includes('白色服装'))
  await waitText('消费者服务费 · 5%')
  await waitText('化妆师服务费 · 5%')
  await page.screenshot({ path: resolve(outputPath, '03-booking-demand-fees.png'), fullPage: true })
  results.tests.push({ name: 'confirmed-demand-service-date-budget-notes-fees-handoff', status: 'passed', hasScheduleDraft: hasDraft })
  if (hasDraft)
  {
    await page.locator('input[aria-label="预约称呼"]').fill('OPC 本机验收')
    await page.locator('input[aria-label="约定地点"]').fill('中山大学珠海校区允许服务的公共场所')
    await page.locator('.consent-row').first().click()
    await clickText('阅读风险与协议，提交预约')
    const consentDialog = page.locator('.legal-consent-dialog')
    await consentDialog.waitFor({ state: 'visible' })
    const declarations = consentDialog.locator('.legal-consent-checks [role="checkbox"]')
    assert.equal(await declarations.count(), 3)
    const confirmConsent = consentDialog.locator('.legal-consent-actions uni-button').filter({ hasText: '逐项确认并继续' })
    for (let index = 0; index < 3; index++) assert.equal(await declarations.nth(index).getAttribute('aria-checked'), 'false')
    assert.notEqual(await confirmConsent.getAttribute('disabled'), null)
    await page.screenshot({ path: resolve(outputPath, '03b-booking-legal-unchecked.png'), fullPage: true })
    for (let index = 0; index < 3; index++)
    {
      await declarations.nth(index).click()
      assert.equal(await declarations.nth(index).getAttribute('aria-checked'), 'true')
      if (index < 2) assert.notEqual(await confirmConsent.getAttribute('disabled'), null)
    }
    await confirmConsent.click()
    await consentDialog.waitFor({ state: 'hidden' })
    await waitText('预约申请已送达')
    results.tests.push({ name: 'booking-independent-adult-terms-data-unchecked-confirmation', status: 'passed' })
    await clickText('查看我的预约')
    await waitText('OPC 本机验收').catch(() => waitText('已确认的妆造需求'))
    assert((await page.locator('.booking-card .confirmed-demand').first().innerText()).includes('500'))
    await assertDemandScene(page.locator('.booking-card .confirmed-demand').first())
    await page.screenshot({ path: resolve(outputPath, '04-persisted-demand-fees.png'), fullPage: true })
    results.tests.push({ name: 'booking-snapshot-persists-after-submit', status: 'passed' })
    await navigate('/pages/match/index')
    await waitText('找个合适的方案')
    await page.locator('textarea[aria-label="妆造需求，最多500字"]').fill(demandText.replace('1人', '3人'))
    await clickText('整理需求')
    await clickText('确认需求，查看方案')
    await page.locator('.draft-assignments').waitFor({ state: 'visible' })
    const groupText = await page.locator('.draft-assignments').first().innerText()
    assert(groupText.includes('3 人'))
    const firstTimes = firstAssignmentText.match(/\d{2}:\d{2}/g) || []
    const groupTimes = groupText.match(/\d{2}:\d{2}/g) || []
    assert(groupTimes[0] >= firstTimes[1])
    await page.screenshot({ path: resolve(outputPath, '05-group-draft-avoids-booked-slot.png'), fullPage: true })
    await page.locator('.draft-assignments uni-button').first().click()
    await clickText('聊好后预约')
    await waitText('确认这次预约')
    assert.equal(await page.locator('input[aria-label="服务人数"]').inputValue(), '3')
    await assertDemandScene(page.locator('.confirmed-demand'))
    await waitText('多人非按人计价的服务需确认整单基价')
    results.tests.push({ name: 'three-person-draft-avoids-existing-booking-and-preserves-assignment', status: 'passed' })
  }
  await navigate('/pages/legal/index?type=about')
  await waitText('关于小咪约妆')
  await clickText('服务费')
  const feeTerms = await page.locator('.document-section').filter({ has: page.getByText('服务费', { exact: true }) }).locator('.document-section__body').innerText()
  assert(feeTerms.includes('不收入驻费、月费或工具使用门槛费'))
  assert(feeTerms.includes('消费者和化妆师各承担5%服务费'))
  assert(feeTerms.includes('消费者应付210元'))
  assert(feeTerms.includes('化妆师结算190元'))
  assert(feeTerms.includes('尚未开通在线支付、实际收取或分账'))
  await waitText(appVersion)
  await page.screenshot({ path: resolve(outputPath, '06-service-fee-terms.png'), fullPage: true })
  await navigate('/pages/legal/index?type=privacy')
  await waitText('隐私说明')
  await clickText('预约记录')
  const privacyTerms = await page.locator('.document-section').filter({ has: page.getByText('预约记录', { exact: true }) }).locator('.document-section__body').innerText()
  assert(privacyTerms.includes('经你确认的场景、风格、预算和日期会随预约保存'))
  assert(privacyTerms.includes('参考服务费和费率版本仅用于核对，不代表支付'))
  await page.screenshot({ path: resolve(outputPath, '07-demand-snapshot-privacy.png'), fullPage: true })
  results.tests.push({ name: 'service-fee-terms-version-and-demand-snapshot-privacy', status: 'passed' })
  const viewport = await page.evaluate(() => ({ width: document.documentElement.clientWidth, scrollWidth: document.documentElement.scrollWidth }))
  assert(viewport.scrollWidth <= viewport.width + 1)
  assert.equal(errors.length, 0)
  results.status = 'passed'
}
catch (error)
{
  results.status = 'failed'
  results.error = error.stack || error.message
  await page.screenshot({ path: resolve(outputPath, 'failure.png'), fullPage: true }).catch(() => {})
  process.exitCode = 1
}
finally
{
  results.finishedAt = new Date().toISOString()
  await writeFile(resolve(outputPath, 'results.json'), JSON.stringify(results, null, 2) + '\n')
  await context.close()
  await browser.close()
}
console.log(JSON.stringify(results, null, 2))
