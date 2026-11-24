import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'

const check = (uri: string) => spawnSync(process.execPath, ['scripts/check-mongo-topology.mjs'], {
  env: { ...process.env, MONGODB_URI: uri }, encoding: 'utf8', timeout: 7500,
})

it('produção e desenvolvimento em Docker só iniciam o servidor após o preflight', () => {
  expect(readFileSync('Dockerfile', 'utf8')).toContain('node scripts/check-mongo-topology.mjs && exec node server.js')
  expect(readFileSync('docker-compose.yml', 'utf8')).toContain('node scripts/check-mongo-topology.mjs && exec pnpm exec next dev')
})

it('sem URI, orienta o operador e impede a inicialização', () => {
  const result = check('')
  expect(result.status).toBe(1)
  expect(result.stderr).toContain('Defina MONGODB_URI')
})

it.skipIf(!process.env.MONGO_PREFLIGHT_STANDALONE_TEST_URI)('standalone: recusa o deploy com instrução acionável', () => {
  const uri = process.env.MONGO_PREFLIGHT_STANDALONE_TEST_URI!
  const result = check(uri)
  expect(result.status).toBe(1)
  expect(result.stderr).toContain('Migre a topologia')
  expect(result.stderr).not.toContain(uri)
})

it.skipIf(!process.env.WHATSAPP_PLAN_SLOT_TEST_URI)('replica set gravável: libera o deploy', () => {
  const result = check(process.env.WHATSAPP_PLAN_SLOT_TEST_URI!)
  expect(result.status, result.stderr).toBe(0)
})
