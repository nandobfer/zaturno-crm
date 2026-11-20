import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ clientFindOne: vi.fn(), contactFindOne: vi.fn(), branchFindOne: vi.fn(), names: vi.fn() }))
const lean = (value: unknown) => ({ select: () => ({ lean: async () => value }) })

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/db/models/Client', () => ({ Client: { findOne: (...a: unknown[]) => lean(mocks.clientFindOne(...a)) } }))
vi.mock('@/lib/db/models/Contact', () => ({ Contact: { findOne: (...a: unknown[]) => lean(mocks.contactFindOne(...a)) } }))
vi.mock('@/lib/db/models/Branch', () => ({ Branch: { findOne: (...a: unknown[]) => lean(mocks.branchFindOne(...a)) } }))
vi.mock('@/lib/db/models/Lead', () => ({ Lead: {} }))
vi.mock('@/lib/db/models/CampaignRecipient', () => ({ CampaignRecipient: {} }))
vi.mock('@/features/users/services/user-display-names', () => ({ userDisplayNames: mocks.names }))

import { audienceSample } from '@/features/campaigns/services/audience-service'
import { companyCtx, IDS } from '../../helpers/auth'

const result = (incluidos: unknown[]) => ({ clientes: incluidos.length, contatos: 1, exclusoes: { foraFiliais: 0, foraFiltros: 0, semWhatsapp: 0, optOut: 0 }, incluidos }) as never

beforeEach(() => {
  vi.clearAllMocks()
  mocks.clientFindOne.mockReturnValue({ razaoSocial: 'Fazenda Sol', nomeFantasia: null, cidade: 'Rio Verde', uf: 'GO', vendedorId: 'v1', filialId: 'b1' })
  mocks.contactFindOne.mockReturnValue({ nome: 'Maria Souza' })
  mocks.branchFindOne.mockReturnValue({ nome: 'Filial Rio Verde' })
  mocks.names.mockResolvedValue(new Map([['v1', 'Carlos']]))
})

describe('amostra do público para a prévia do template', () => {
  it('traz os dados do primeiro cliente incluído, sempre filtrando pela empresa', async () => {
    const sample = await audienceSample(companyCtx(['gerente']), result([{ id: 'c1', contatos: [{ id: 'k0', whatsappValido: false }, { id: 'k1', whatsappValido: true }] }]))
    expect(sample).toEqual({
      cliente: { razaoSocial: 'Fazenda Sol', nomeFantasia: null, cidade: 'Rio Verde', uf: 'GO' },
      contato: { nome: 'Maria Souza' },
      responsavel: { vendedor: 'Carlos', filial: 'Filial Rio Verde' },
    })
    expect(mocks.clientFindOne).toHaveBeenCalledWith({ _id: 'c1', companyId: IDS.companyA })
    expect(mocks.contactFindOne).toHaveBeenCalledWith({ _id: 'k1', companyId: IDS.companyA })
  })

  it('público vazio não tem amostra', async () => {
    expect(await audienceSample(companyCtx(['gerente']), result([]))).toBeNull()
    expect(mocks.clientFindOne).not.toHaveBeenCalled()
  })
})
