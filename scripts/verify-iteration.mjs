import { spawn } from 'node:child_process'
import { createWriteStream } from 'node:fs'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const date = new Intl.DateTimeFormat('en-CA',
{
  timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit',
}).format(new Date())
const output = resolve(root, 'docs', 'verification', date)
await mkdir(output, { recursive: true })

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
