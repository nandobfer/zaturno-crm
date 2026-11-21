import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const mocks = vi.hoisted(() => ({ verify: vi.fn(), tick: vi.fn() }))

vi.mock('@/lib/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }))
vi.mock('@/features/routines/utils/cron-auth', () => ({ verifySchedulerTickToken: mocks.verify }))
vi.mock('@/features/campaigns/dispatch/engine', () => ({ runCampaignDispatchTick: mocks.tick }))

import { GET, POST } from '@/app/api/routines/campaign-dispatch-tick/route'

const req = () => new NextRequest('http://x/api/routines/campaign-dispatch-tick', { headers: { authorization: 'Bearer segredo' } })

beforeEach(() => {
  vi.clearAllMocks()
  mocks.verify.mockResolvedValue(true)
  mocks.tick.mockResolvedValue({ campanhas: 1, enviados: 3, falhas: 0 })
})

describe('/api/routines/campaign-dispatch-tick (relógio do motor na Vercel)', () => {
  it('sem o token do cron → 401 e o motor não roda', async () => {
    mocks.verify.mockResolvedValue(false)
    expect((await GET(req())).status).toBe(401)
    expect(mocks.tick).not.toHaveBeenCalled()
  })

  it('com o token roda um ciclo com orçamento abaixo do limite da função e devolve o resumo', async () => {
    const res = await POST(req())
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ success: true, campanhas: 1, enviados: 3, falhas: 0 })
    expect(mocks.tick).toHaveBeenCalledWith({ budgetMs: 50_000 })
  })

  it('falha no ciclo → 500 com mensagem pt-BR', async () => {
    mocks.tick.mockRejectedValue(new Error('boom'))
    const res = await GET(req())
    expect(res.status).toBe(500)
    expect((await res.json()).error).toBe('Erro ao executar o ciclo de disparo')
  })
})
