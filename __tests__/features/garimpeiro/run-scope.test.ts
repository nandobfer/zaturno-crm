import { describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))

import { companyRunsFilter } from '@/features/garimpeiro/services/run-service'
import { turnFailureMessage } from '@/features/garimpeiro/engine/turn'

const ctxWith = (filter: Record<string, unknown>) => ({ companyId: 'aaaaaaaaaaaaaaaaaaaaaaaa', scopedFilter: vi.fn(async () => ({ companyId: 'c', ...filter })) }) as never

describe('execuções no escopo de filial de garimpeiro.view', () => {
  it('sem restrição: todas as execuções da empresa', async () => {
    expect(await companyRunsFilter(ctxWith({}))).toEqual({ companyId: 'c' })
  })

  it('filial restrita: execuções sem cliente entregue e as que entregaram cliente de uma filial sua', async () => {
    expect(await companyRunsFilter(ctxWith({ filialId: { $in: ['f1'] } }))).toEqual({ companyId: 'c', $or: [{ clientId: null }, { filialId: { $in: ['f1'] } }] })
  })

  it('escopo vazio: só as execuções sem cliente entregue', async () => {
    expect(await companyRunsFilter(ctxWith({ _id: { $in: [] } }))).toEqual({ companyId: 'c', $or: [{ clientId: null }] })
  })
})

describe('falha do modelo no turno', () => {
  it('mensagem humana por tipo de falha, sem texto cru do provedor', () => {
    expect(turnFailureMessage('provider')).toMatch(/Integrações › Inteligência artificial/)
    expect(turnFailureMessage('invalid')).toMatch(/resposta inválida/)
    expect(turnFailureMessage('aborted')).toMatch(/interrompida/)
  })
})
