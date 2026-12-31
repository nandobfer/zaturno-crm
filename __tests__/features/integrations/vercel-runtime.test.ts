import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  startCronScheduler: vi.fn(),
  startCampaignDispatchClock: vi.fn(),
  recoverAtBoot: vi.fn(),
}))

vi.mock('@/features/campaigns/dispatch/clock', () => ({ startCampaignDispatchClock: mocks.startCampaignDispatchClock }))
vi.mock('@/features/marketing/reconciliation/job', () => ({ recoverAtBoot: mocks.recoverAtBoot }))

vi.mock('@/lib/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() }, loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }) }))

import { schedulerMode, vercelProductionUrl } from '@/lib/integrations/platform'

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
    // ZC-71: o agendador é o da central (`@nandobfer/integracoes`); a central do CRM é criada antes dele.
    vi.doMock('@nandobfer/integracoes/server', () => ({ startCronScheduler: mocks.startCronScheduler }))
    vi.doMock('@/lib/integrations/runtime', () => ({ integrations: {} }))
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

  it('fora da Vercel (Docker) inicia ambos os agendadores mesmo quando a recuperação falha', async () => {
    vi.useFakeTimers()
    mocks.recoverAtBoot.mockRejectedValueOnce(new Error('Banco indisponível'))
    const { logger } = await import('@/lib/logger')
    const { register } = await import('@/instrumentation')
    await register()
    expect(mocks.startCronScheduler).toHaveBeenCalledTimes(1)
    expect(mocks.startCampaignDispatchClock).toHaveBeenCalledTimes(1)
    await vi.waitFor(() => expect(logger.error).toHaveBeenCalledWith(expect.stringContaining('A rotina de Marketing tentará novamente')))
  })

  it('no runtime edge não inicia o agendador nem o relógio de disparo', async () => {
    vi.stubEnv('NEXT_RUNTIME', 'edge')
    const { register } = await import('@/instrumentation')
    await register()
    expect(mocks.startCronScheduler).not.toHaveBeenCalled()
    expect(mocks.startCampaignDispatchClock).not.toHaveBeenCalled()
  })
})
