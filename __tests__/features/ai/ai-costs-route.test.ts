import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

/** ZC-63: GET /api/ai/costs — painel "Custos por agente" (sessão interna + `integrations.ai.view`). */

const mocks = vi.hoisted(() => ({ getAuthContext: vi.fn(), computeAiCosts: vi.fn() }))

vi.mock('@/lib/auth/server', () => ({ getAuthContext: mocks.getAuthContext }))
vi.mock('@/lib/logger', () => ({ logApiError: vi.fn(), logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() }, loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }) }))
vi.mock('@/features/ai-billing/server/usage-costs', () => ({ computeAiCosts: mocks.computeAiCosts }))

import { GET } from '@/app/api/ai/costs/route'
import { buildAuthContext } from '@/lib/auth/context'
import { makeRoleRow, makeUser } from '../../helpers/auth'

const caller = (permissoes: string[]) => buildAuthContext(makeUser([], [], { cargos: [makeRoleRow('custom', { _id: 'c'.repeat(24), posicao: 1, permissoes })] }))
const request = (search = '') => new NextRequest(`http://localhost/api/ai/costs${search}`)
const empty = { params: Promise.resolve({}) }

beforeEach(() => {
  vi.clearAllMocks()
  mocks.computeAiCosts.mockResolvedValue({ total: { requests: 0 }, agents: [], days: [], calendarDays: 0, breakdown: { providers: [], models: [], plans: [], companies: [] } })
})

describe('GET /api/ai/costs', () => {
  it('devolve o painel com o período e o agente', async () => {
    mocks.getAuthContext.mockResolvedValue(caller(['integrations.ai.view']))
    const res = await GET(request('?from=2026-11-01T03:00:00.000Z&to=2026-11-27T02:59:59.999Z&agent=garimpeiro'), empty)
    expect(res.status).toBe(200)
    expect(mocks.computeAiCosts).toHaveBeenCalledWith({ from: '2026-11-01T03:00:00.000Z', to: '2026-11-27T02:59:59.999Z', agent: 'garimpeiro' })
    expect((await res.json()).data.calendarDays).toBe(0)
  })

  it('repassa o filtro de empresa (id ou none)', async () => {
    mocks.getAuthContext.mockResolvedValue(caller(['integrations.ai.view']))
    expect((await GET(request(`?company=${'a'.repeat(24)}`), empty)).status).toBe(200)
    expect(mocks.computeAiCosts).toHaveBeenLastCalledWith({ company: 'a'.repeat(24) })
    expect((await GET(request('?company=none&agent=assistente'), empty)).status).toBe(200)
    expect(mocks.computeAiCosts).toHaveBeenLastCalledWith({ company: 'none', agent: 'assistente' })
  })

  it('empresa inválida responde 400 "Empresa inválida" sem consultar', async () => {
    mocks.getAuthContext.mockResolvedValue(caller(['integrations.ai.view']))
    const res = await GET(request('?company=abc'), empty)
    expect(res.status).toBe(400)
    expect(JSON.stringify(await res.json())).toContain('Empresa inválida')
    expect(mocks.computeAiCosts).not.toHaveBeenCalled()
  })

  it('sem integrations.ai.view responde 403 sem consultar', async () => {
    mocks.getAuthContext.mockResolvedValue(caller(['integrations.view']))
    expect((await GET(request(), empty)).status).toBe(403)
    expect(mocks.computeAiCosts).not.toHaveBeenCalled()
  })

  it('período inválido ou agente desconhecido responde 400', async () => {
    mocks.getAuthContext.mockResolvedValue(caller(['integrations.ai.view']))
    expect((await GET(request('?from=ontem'), empty)).status).toBe(400)
    expect((await GET(request('?from=2026-11-20T00:00:00Z&to=2026-11-01T00:00:00Z'), empty)).status).toBe(400)
    expect((await GET(request('?agent=xpto'), empty)).status).toBe(400)
    expect(mocks.computeAiCosts).not.toHaveBeenCalled()
  })
})
