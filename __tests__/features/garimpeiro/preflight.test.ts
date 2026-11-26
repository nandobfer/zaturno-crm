import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ company: vi.fn(), state: vi.fn(), plan: vi.fn() }))

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/db/models/Company', () => ({ Company: { exists: mocks.company } }))
vi.mock('@/lib/logger', () => ({ loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }) }))
vi.mock('@/features/garimpeiro/services/settings-service', () => ({ garimpeiroState: mocks.state }))
vi.mock('@/features/garimpeiro/services/plan', () => ({ planRefusal: mocks.plan }))

import { checkGarimpeiroPreflight } from '@/features/garimpeiro/services/preflight'

const COMPANY = 'aaaaaaaaaaaaaaaaaaaaaaaa'
const ready = (over: Record<string, unknown> = {}) => ({ global: true, settings: { ativo: true }, pendencias: [], ...over })

beforeEach(() => {
  vi.clearAllMocks()
  mocks.company.mockResolvedValue({ _id: COMPANY })
  mocks.state.mockResolvedValue(ready())
  mocks.plan.mockResolvedValue(null)
})

describe('checagem inicial do turno (ponto único)', () => {
  it('tudo pronto → null', async () => {
    expect(await checkGarimpeiroPreflight(COMPANY)).toBeNull()
  })

  it('a ordem decide a mensagem: global antes da empresa, configuração antes do plano', async () => {
    mocks.state.mockResolvedValue(ready({ global: false, settings: { ativo: false } }))
    expect(await checkGarimpeiroPreflight(COMPANY)).toMatch(/Integrações › Inteligência artificial/)
    mocks.state.mockResolvedValue(ready({ settings: { ativo: false } }))
    expect(await checkGarimpeiroPreflight(COMPANY)).toMatch(/desligado nesta empresa/)
    mocks.state.mockResolvedValue(ready({ pendencias: [{ codigo: 'minima', mensagem: 'Defina a pontuação mínima' }] }))
    mocks.plan.mockResolvedValue('Limite atingido')
    expect(await checkGarimpeiroPreflight(COMPANY)).toBe('Configuração incompleta: Defina a pontuação mínima')
    expect(mocks.plan).not.toHaveBeenCalled()
  })

  it('limite do plano (ou clientes cheio) recusa com a mensagem do plano', async () => {
    mocks.plan.mockResolvedValue('O limite de clientes cadastrados do plano foi atingido')
    expect(await checkGarimpeiroPreflight(COMPANY)).toBe('O limite de clientes cadastrados do plano foi atingido')
  })

  it('empresa inativa recusa; falha na leitura recusa (falha fechada) sem detalhe interno', async () => {
    mocks.company.mockResolvedValueOnce(null)
    expect(await checkGarimpeiroPreflight(COMPANY)).toBe('Empresa inativa')
    mocks.state.mockRejectedValueOnce(new Error('mongo caiu'))
    const reason = await checkGarimpeiroPreflight(COMPANY)
    expect(reason).toMatch(/recusada/)
    expect(reason).not.toMatch(/mongo/)
  })
})
