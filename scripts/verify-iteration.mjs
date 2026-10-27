import { spawn } from 'node:child_process'
import { createWriteStream } from 'node:fs'
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const date = new Intl.DateTimeFormat('en-CA',
{
  timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit',
}).format(new Date())
const output = process.env.MILOW_VERIFICATION_DIR
  ? resolve(process.env.MILOW_VERIFICATION_DIR)
  : resolve(root, '小咪约妆_检测记录', '双端同步', date)
await mkdir(output, { recursive: true })

async function collectFiles(folder)
{
  const files = []
  for (const entry of await readdir(folder, { withFileTypes: true }))
  {
    if (entry.name === '.DS_Store') continue
    const path = resolve(folder, entry.name)
    if (entry.isDirectory())
    {
      for (const child of await collectFiles(path)) files.push(`${entry.name}/${child}`)
    }
    else files.push(entry.name)
  }
  return files.sort()
}

async function verifySharedBusiness()
{
  const folders = ['小咪约妆-网页端', '小咪约妆-微信小程序']
  const version = JSON.parse(await readFile(resolve(root, 'package.json'), 'utf8')).version
  let versionCode
  for (const folder of folders)
  {
    for (const file of ['package.json', 'apps/miniapp/package.json'])
    {
      const current = JSON.parse(await readFile(resolve(root, folder, file), 'utf8'))
      if (current.version !== version) throw new Error(`${folder}/${file} 版本未同步`)
    }
    const manifest = JSON.parse(await readFile(resolve(root, folder, 'apps/miniapp/src/manifest.json'), 'utf8'))
    if (manifest.versionName !== version) throw new Error(`${folder} 应用版本未同步`)
    if (versionCode !== undefined && manifest.versionCode !== versionCode) throw new Error('两端应用构建版本未同步')
    versionCode = manifest.versionCode
  }
  const sharedFiles = [
    'packages/contracts/src/legalConsent.ts',
    'cloud/functions/assistant/index.ts',
    'cloud/functions/legal/index.ts',
    'cloud/shared/legalConsent.ts',
    'apps/miniapp/src/services/legalConsent.ts',
  ]
  for (const directory of ['packages/validation/src', 'server/src'])
  {
    const lists = await Promise.all(folders.map(folder => collectFiles(resolve(root, folder, directory))))
    if (JSON.stringify(lists[0]) !== JSON.stringify(lists[1])) throw new Error(`${directory} 两端文件清单未同步`)
    for (const file of lists[0]) sharedFiles.push(`${directory}/${file}`)
  }
  for (const file of sharedFiles)
  {
    const contents = await Promise.all(folders.map(folder => readFile(resolve(root, folder, file))))
    if (!contents[0].equals(contents[1])) throw new Error(`${file} 共享业务未同步`)
  }
  await writeFile(resolve(output, 'shared-checks.json'), JSON.stringify(
  {
    status: 'passed', version, versionCode, sharedFiles, checkedAt: new Date().toISOString(),
  }, null, 2) + '\n')
  process.stdout.write(`shared: v${version}: ${sharedFiles.length} files: passed\n`)
}

await verifySharedBusiness()

async function runProject(name, folder, steps)
{
  const result =
  {
    project: folder,
    scope: 'local',
    startedAt: new Date().toISOString(),
    steps: [],
  }
  const report = resolve(output, `${name}-checks.json`)
  for (const args of steps)
  {
    const label = args.join(' ')
    const logName = `${name}-${label.replaceAll(/[^a-zA-Z0-9_-]/g, '-')}.log`
    const entry = { command: `pnpm ${label}`, status: 'running', log: logName }
    result.steps.push(entry)
    await writeFile(report, JSON.stringify(result, null, 2) + '\n')
    const stream = createWriteStream(resolve(output, logName))
    const code = await new Promise((done) =>
    {
      const child = spawn('pnpm', args,
      {
        cwd: resolve(root, folder),
        env: process.env,
        stdio: ['ignore', 'pipe', 'pipe'],
      })
      child.stdout.pipe(stream, { end: false })
      child.stderr.pipe(stream, { end: false })
      child.once('error', (error) =>
      {
        stream.write(String(error))
        done(1)
      })
      child.once('close', (exitCode) => done(exitCode ?? 1))
    })
    await new Promise((done) => stream.end(done))
    entry.status = code === 0 ? 'passed' : 'failed'
    entry.exitCode = code
    await writeFile(report, JSON.stringify(result, null, 2) + '\n')
    process.stdout.write(`${name}: ${label}: ${entry.status}\n`)
    if (code !== 0)
    {
      process.stdout.write((await readFile(resolve(output, logName), 'utf8')).slice(-5000))
      return false
    }
  }
  result.finishedAt = new Date().toISOString()
  await writeFile(report, JSON.stringify(result, null, 2) + '\n')
  return true
}

const passed = await Promise.all([
  runProject('web', '小咪约妆-网页端', [
    ['typecheck'], ['test'], ['build:server'], ['build:cloud'], ['build:web'], ['build:web:demo'], ['check:static'], ['check:release'], ['exec', 'node', 'scripts/check-web-release.mjs', '--demo'], ['sync:desktop'],
  ]),
  runProject('mini', '小咪约妆-微信小程序', [
    ['typecheck'], ['test'], ['check:static'], ['build:server'], ['build:cloud'], ['build'], ['check:wxss'], ['sync:desktop'],
  ]),
])
if (!passed.every(Boolean)) process.exitCode = 1
