import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ run: vi.fn(), texts: vi.fn() }))

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/db/models/GarimpeiroRun', () => ({ GarimpeiroRun: { findOne: () => ({ lean: async () => mocks.run() }) } }))
vi.mock('@/lib/db/models/Company', () => ({ Company: { find: () => ({ select: () => ({ lean: async () => [] }) }) } }))
vi.mock('@/lib/db/models/Client', () => ({ Client: { find: () => ({ select: () => ({ lean: async () => [] }) }) } }))
vi.mock('@/features/garimpeiro/services/reason-service', () => ({ reasonTexts: mocks.texts }))

import { Types } from 'mongoose'
import { getRunDetail } from '@/features/garimpeiro/services/run-service'

const COMPANY = new Types.ObjectId('aaaaaaaaaaaaaaaaaaaaaaaa')
const MOTIVO = 'eeeeeeeeeeeeeeeeeeeeeeee'
const candidate = (descarte: unknown) => ({ nome: 'Mind7Marketing', site: 'mind7.com.br', pontuacao: [], total: 0, minima: 50, descarte, entregue: false })

beforeEach(() => {
  vi.clearAllMocks()
  mocks.texts.mockResolvedValue(new Map([[MOTIVO, 'Agência parceira de CRM concorrente (ex.: Kommo)']]))
})

describe('detalhe da execução com o motivo que barrou (ZC-66)', () => {
  it('resolve o texto do motivo de cada candidata descartada por desqualificação', async () => {
    mocks.run.mockReturnValue({
      _id: new Types.ObjectId(),
      companyId: COMPANY,
      status: 'concluida',
      origem: 'agendada',
      queuedAt: new Date(),
      clientId: null,
      candidatas: [candidate({ motivo: 'desqualificacao', motivoId: MOTIVO, detalhe: 'Selo parceiro oficial Kommo' }), candidate({ motivo: 'abaixo_minima', motivoId: null, detalhe: '40 de 50 pontos' })],
      passos: [],
    })
    const detail = await getRunDetail(String(new Types.ObjectId()), null)
    expect(mocks.texts).toHaveBeenCalledWith(String(COMPANY), [MOTIVO])
    expect(detail.candidatas[0]!.descarte).toEqual({ motivo: 'desqualificacao', motivoId: MOTIVO, motivoTexto: 'Agência parceira de CRM concorrente (ex.: Kommo)', detalhe: 'Selo parceiro oficial Kommo' })
    expect(detail.candidatas[1]!.descarte).toEqual({ motivo: 'abaixo_minima', motivoId: null, motivoTexto: null, detalhe: '40 de 50 pontos' })
  })
})
