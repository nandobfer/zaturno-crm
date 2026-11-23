import { describe, expect, it, vi } from 'vitest'

/**
 * Etapas do Segmento da campanha (ZC-29): as colunas são as do quadro da empresa. Uma chave que não
 * existe é recusada (400 `COLUMN_NOT_FOUND`) e Opt-out não é etapa de público (esses clientes são
 * excluídos de qualquer campanha).
 */

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: vi.fn() }))
vi.mock('@/lib/pusher/channels', () => ({ publishCompanyEvent: vi.fn() }))
vi.mock('@/lib/db/models/Campaign', () => ({ Campaign: {} }))
vi.mock('@/lib/db/models/CampaignRecipient', () => ({ CampaignRecipient: {} }))
vi.mock('@/lib/db/models/Offer', () => ({ Offer: {} }))
vi.mock('@/lib/db/models/Product', () => ({ Product: {} }))
vi.mock('@/features/goal-types/services/goal-type-service', () => ({ goalTypesByIds: vi.fn(async () => []) }))
vi.mock('@/features/funnel/services/funnel-board-service', async () => {
  const { DEFAULT_FUNNEL_BOARD, columnOf } = await import('@/features/funnel/board')
  const { DomainError } = await import('@/lib/auth/company-route')
  const board = {
    ...DEFAULT_FUNNEL_BOARD,
    colunas: [...DEFAULT_FUNNEL_BOARD.colunas, { key: 'col-negociacao', nome: 'Negociação', cor: '#2563EB', icone: 'handshake' as const, descricao: '', tipo: 'andamento' as const, permiteCriacao: true, cancelaCotacoes: false, exigeJustificativa: false }],
    ordem: ['prospeccao', 'lead', 'col-negociacao', 'venda_quente', 'convertido'],
  }
  return {
    getFunnelBoard: async () => board,
    assertStage: (current: typeof board, key: string) => columnOf(current, key) ?? (() => { throw new DomainError(400, `A etapa "${key}" não existe no funil desta empresa.`, 'COLUMN_NOT_FOUND') })(),
    assertCreatableStage: vi.fn(),
  }
})

import { toDocument } from '@/features/campaigns/services/campaign-service'
import { companyCtx } from '../../helpers/auth'

const document = (etapas: string[]) =>
  toDocument(companyCtx(['gerente']), { segmento: { filiais: 'todas', filtros: { etapas }, excluidos: [] } } as never)

describe('etapas do Segmento da campanha', () => {
  it('aceita a chave de uma coluna criada pela empresa', async () => {
    const doc = await document(['col-negociacao', 'lead'])
    expect((doc.segmento as { filtros: { etapas: string[] } }).filtros.etapas).toEqual(['col-negociacao', 'lead'])
  })

  it('chave inexistente → 400 COLUMN_NOT_FOUND', async () => {
    await expect(document(['sumiu'])).rejects.toMatchObject({ status: 400, code: 'COLUMN_NOT_FOUND' })
  })

  it('Opt-out não é etapa de público → 400 (esses clientes ficam fora de qualquer campanha)', async () => {
    await expect(document(['opt_out'])).rejects.toMatchObject({ status: 400, code: 'INVALID_SEGMENT_STAGE' })
  })
})
