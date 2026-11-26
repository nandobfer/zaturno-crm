import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  startCronScheduler: vi.fn(),
  startCampaignDispatchClock: vi.fn(),
  runAllIntegrationHealthChecks: vi.fn(),
}))

vi.mock('@/features/campaigns/dispatch/clock', () => ({ startCampaignDispatchClock: mocks.startCampaignDispatchClock }))

vi.mock('@/lib/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }))
vi.mock('@/features/integrations/services/integration-test-runner', () => ({
  runAllIntegrationHealthChecks: mocks.runAllIntegrationHealthChecks,
}))

import { schedulerMode, vercelProductionUrl } from '@/lib/integrations/runtime'

beforeEach(() => {
  vi.clearAllMocks()
  vi.resetModules()
  vi.stubEnv('VERCEL', '')
  vi.stubEnv('VERCEL_PROJECT_PRODUCTION_URL', '')
  vi.stubEnv('VERCEL_URL', '')
  vi.stubEnv('PORT', '3868')
})

afterEach(() => {
  vi.unstubAllEnvs()
  vi.useRealTimers()
})

describe('runtime do agendador', () => {
  it('fora da Vercel: tick interno e sem URL pública', () => {
    expect(schedulerMode()).toBe('internal')
    expect(vercelProductionUrl()).toBeNull()
  })

  it('na Vercel: modo vercel-cron e URL de produção com https', () => {
    vi.stubEnv('VERCEL', '1')
    vi.stubEnv('VERCEL_PROJECT_PRODUCTION_URL', 'crm.example.com')
    expect(schedulerMode()).toBe('vercel-cron')
    expect(vercelProductionUrl()).toBe('https://crm.example.com')
  })
})

describe('defaultInternalBaseUrl', () => {
  it('usa 127.0.0.1:PORT fora da Vercel', async () => {
    const { defaultInternalBaseUrl } = await import('@/lib/integrations/config')
    expect(defaultInternalBaseUrl()).toBe('http://127.0.0.1:3868')
  })

  it('na Vercel usa o domínio de produção (não existe 127.0.0.1:PORT)', async () => {
    vi.stubEnv('VERCEL', '1')
    vi.stubEnv('VERCEL_PROJECT_PRODUCTION_URL', 'crm.example.com')
    const { defaultInternalBaseUrl } = await import('@/lib/integrations/config')
    expect(defaultInternalBaseUrl()).toBe('https://crm.example.com')
  })
})

describe('instrumentation.register', () => {
  beforeEach(() => {
    vi.stubEnv('NEXT_RUNTIME', 'nodejs')
    vi.doMock('@/features/integrations/scheduler/cron-scheduler', () => ({
      startCronScheduler: mocks.startCronScheduler,
    }))
  })

  it('na Vercel não agenda nada em processo (o Vercel Cron chama o tick)', async () => {
    vi.stubEnv('VERCEL', '1')
    const setIntervalSpy = vi.spyOn(globalThis, 'setInterval')
    const { register } = await import('@/instrumentation')
    await register()
    expect(mocks.startCronScheduler).not.toHaveBeenCalled()
    expect(setIntervalSpy).not.toHaveBeenCalled()
    setIntervalSpy.mockRestore()
  })

  it('fora da Vercel (Docker) inicia o agendador interno e o relógio do motor de disparo', async () => {
    vi.useFakeTimers()
    const { register } = await import('@/instrumentation')
    await register()
    expect(mocks.startCronScheduler).toHaveBeenCalledTimes(1)
    expect(mocks.startCampaignDispatchClock).toHaveBeenCalledTimes(1)
  })

  it('no runtime edge não inicia o agendador nem o relógio de disparo', async () => {
    vi.stubEnv('NEXT_RUNTIME', 'edge')
    const { register } = await import('@/instrumentation')
    await register()
    expect(mocks.startCronScheduler).not.toHaveBeenCalled()
    expect(mocks.startCampaignDispatchClock).not.toHaveBeenCalled()
  })
})

describe('registerBuiltInJobs', () => {
  it('registra o health check sem startCronScheduler, de forma idempotente', async () => {
    vi.doUnmock('@/features/integrations/scheduler/cron-scheduler')
    const getIntegrationConfig = vi.fn().mockResolvedValue({
      schedulerEnabled: true,
      cronSecret: undefined,
      jobs: [{ id: 'integrations-health-check', label: 'Status', kind: 'internal', schedule: { type: 'interval', minutes: 5 }, enabled: true }],
    })
    vi.doMock('@/lib/integrations/config', () => ({ getIntegrationConfig, getInternalBaseUrl: vi.fn() }))
    vi.doMock('@/lib/integrations/debug', () => ({
      integrationDebug: () => ({ step: vi.fn(), success: vi.fn(), error: vi.fn(), request: vi.fn(), response: vi.fn() }),
    }))
    vi.doMock('@/lib/db', () => ({ dbConnect: vi.fn() }))
    const updateOne = vi.fn().mockResolvedValue({ modifiedCount: 0 })
    const findOneAndUpdate = vi.fn().mockResolvedValue({ jobId: 'integrations-health-check' })
    vi.doMock('@/lib/db/models/CronJobState', () => ({ CronJobState: { updateOne, findOneAndUpdate } }))
    mocks.runAllIntegrationHealthChecks.mockResolvedValue({ smtp: { ok: true }, s3: { ok: false } })

    const { registerBuiltInJobs, runSchedulerTick } = await import('@/features/integrations/scheduler/cron-scheduler')
    registerBuiltInJobs()
    registerBuiltInJobs()
    const result = await runSchedulerTick()

    expect(result.executed).toEqual(['integrations-health-check'])
    expect(mocks.runAllIntegrationHealthChecks).toHaveBeenCalledTimes(1)
    const finish = updateOne.mock.calls.at(-1)!
    expect(finish[1].$set.lastStatus).toBe('ok')
  })
})
