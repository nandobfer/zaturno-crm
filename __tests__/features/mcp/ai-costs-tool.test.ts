import { beforeEach, describe, expect, it, vi } from 'vitest'
import { buildAuthContext } from '@/lib/auth/context'
import { runWithTokenPrincipal } from '@/lib/auth/token-principal-store'
import { IDS, makeRoleRow, makeUser, vinculo } from '../../helpers/auth'

/**
 * ZC-63: ferramenta só de leitura `ia_custos_por_agente` pelo executor REAL do MCP e do assistente. Chama a MESMA
 * agregação do painel (`computeAiCosts`), exige `integrations.ai.view` e valida a entrada pelo schema da rota.
 */

const mocks = vi.hoisted(() => ({ auth: null as unknown, computeAiCosts: vi.fn() }))

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/auth/terms', () => ({ assertTermsAccepted: async () => undefined }))
vi.mock('@/lib/logger', async (importOriginal) => ({ ...(await importOriginal<object>()), loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() }), logApiError: vi.fn() }))
vi.mock('@/lib/auth/server', async (importOriginal) => ({ ...(await importOriginal<object>()), getAuthContext: async () => mocks.auth }))
vi.mock('@/features/ai-billing/server/usage-costs', () => ({ computeAiCosts: mocks.computeAiCosts }))

import { errorOutcome, executeTool } from '@/features/mcp/server/tool-executor'
import { MCP_TOOLS } from '@/features/mcp/tools'

const role = (permissoes: string[]) => buildAuthContext(makeUser([], [vinculo(IDS.companyA)], { cargos: [makeRoleRow('teste', { permissoes, escopos: [] })] }))
const tool = MCP_TOOLS.find((item) => item.name === 'ia_custos_por_agente')!

async function call(args: Record<string, unknown>) {
  const outcome = await runWithTokenPrincipal({ authId: 'auth-1', userId: IDS.user, tokenId: 't1', prefixo: 'zt_abc', ferramenta: tool.name }, async () => {
    try {
      return await executeTool(tool, args, mocks.auth as never, { defaultCompanySlug: 'acme' })
    } catch (error) {
      return errorOutcome(error)
    }
  })
  const text = (outcome.result.content[0] as { text: string }).text
  return { ...outcome, text, data: outcome.ok ? JSON.parse(text) : null }
}

beforeEach(() => {
  mocks.computeAiCosts.mockReset()
  mocks.computeAiCosts.mockResolvedValue({ total: { listUsd: 2, effectiveUsd: null, partial: true }, agents: [], days: [], calendarDays: 30, breakdown: { providers: [], models: [], plans: [], companies: [] } })
  mocks.auth = role(['integrations.ai.view'])
})

describe('ia_custos_por_agente', () => {
  it('só leitura, com a permissão da tela', () => {
    expect(tool).toMatchObject({ risco: 'read', permissoes: ['integrations.ai.view'], dominio: 'configuracoes', kind: 'custom' })
  })

  it('chama a agregação do painel com o período e o agente; desconhecido continua null (nunca zero)', async () => {
    const outcome = await call({ de: '2026-11-01T03:00:00.000Z', ate: '2026-11-27T02:59:59.999Z', agente: 'atendente' })
    expect(outcome.ok, outcome.text).toBe(true)
    expect(mocks.computeAiCosts).toHaveBeenCalledWith({ from: '2026-11-01T03:00:00.000Z', to: '2026-11-27T02:59:59.999Z', agent: 'atendente' })
    expect(outcome.data.total).toEqual({ listUsd: 2, effectiveUsd: null, partial: true })
  })

  it('empresa: o id ou sem-empresa (none) recortam a mesma agregação; valor inválido é recusado sem consultar', async () => {
    expect((await call({ empresa: 'b'.repeat(24) })).ok).toBe(true)
    expect(mocks.computeAiCosts).toHaveBeenLastCalledWith(expect.objectContaining({ company: 'b'.repeat(24) }))
    expect((await call({ empresa: 'sem-empresa', agente: 'assistente' })).ok).toBe(true)
    expect(mocks.computeAiCosts).toHaveBeenLastCalledWith(expect.objectContaining({ company: 'none', agent: 'assistente' }))
    mocks.computeAiCosts.mockClear()
    expect((await call({ empresa: 'acme' })).ok).toBe(false)
    expect((await call({ empresa: 'none' })).ok).toBe(false)
    expect(mocks.computeAiCosts).not.toHaveBeenCalled()
  })

  it('sem período: os últimos 30 dias', async () => {
    await call({})
    const { from, to } = mocks.computeAiCosts.mock.calls[0]![0] as { from: string; to?: string }
    expect(Date.now() - Date.parse(from)).toBeGreaterThan(29 * 86_400_000)
    expect(Date.now() - Date.parse(from)).toBeLessThan(31 * 86_400_000)
    expect(to).toBeUndefined()
  })

  it('agente desconhecido e período invertido são recusados sem consultar', async () => {
    expect((await call({ agente: 'xpto' })).ok).toBe(false)
    expect((await call({ de: '2026-11-20T00:00:00Z', ate: '2026-11-01T00:00:00Z' })).ok).toBe(false)
    expect(mocks.computeAiCosts).not.toHaveBeenCalled()
  })

  it('sem integrations.ai.view: recusado sem consultar', async () => {
    mocks.auth = role(['integrations.view'])
    const outcome = await call({})
    expect(outcome.ok).toBe(false)
    expect(mocks.computeAiCosts).not.toHaveBeenCalled()
  })
})
