import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { fileURLToPath } from 'node:url'

// A fresh project gives every invocation its own volume, network and image.
const project = 'edgesift-test-' + randomUUID()
function compose(...args) {
  return execFileSync(
    'docker',
    ['compose', '-p', project, '-f', 'compose.yaml', '-f', '-', ...args],
    {
      cwd: new URL('../../', import.meta.url),
      input: 'services:\n  edgesift:\n    env_file: !reset []\n',
      env: { ...process.env, EDGESIFT_PORT: '0' },
      encoding: 'utf8',
      stdio: ['pipe', 'pipe', 'inherit'],
    },
  ).trim()
}

function port() {
  const address = compose('port', 'edgesift', '8000')
  assert.match(address, /^127\.0\.0\.1:\d+$/)
  return address.split(':')[1]
}

async function get(path) {
  const response = await fetch('http://127.0.0.1:' + port() + '/api/v1/' + path, {
    // Playwright and container recreation both outlive Uvicorn's keep-alive window.
    headers: { Connection: 'close' },
    signal: AbortSignal.timeout(10000),
  })
  assert.equal(response.status, 200)
  return response.json()
}

try {
  compose('up', '--build', '--wait')
  assert.equal((await get('models')).gemini_configured, false)
  assert.deepEqual(await get('prompts'), [])
  execFileSync(
    process.execPath,
    [fileURLToPath(import.meta.resolve('@playwright/test/cli')), 'test'],
    {
      stdio: 'inherit',
      env: { ...process.env, EDGESIFT_TEST_PORT: port() },
    },
  )
  const prompts = await get('prompts')
  const history = await get('playground/history')
  assert.ok(prompts.length && history.length, 'Expected browser tests to create data')
  compose('up', '--force-recreate', '--wait')
  assert.deepEqual(await get('prompts'), prompts)
  assert.deepEqual(await get('playground/history'), history)
  console.log('Saved prompts and history survived container recreation.')
} finally {
  compose('down', '--volumes', '--rmi', 'local')
}
