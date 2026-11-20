import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  saleArea: vi.fn(),
  clientFindOne: vi.fn(),
  offerFind: vi.fn(),
  seller: vi.fn(),
  logo: vi.fn(),
}))

const chain = (value: unknown) => {
  const query = { select: () => query, lean: () => Promise.resolve(value) }
  return query
}

vi.mock('@/lib/db/models/Client', () => ({ Client: { findOne: (...a: unknown[]) => chain(mocks.clientFindOne(...a)) } }))
vi.mock('@/lib/db/models/Offer', () => ({ Offer: { find: (...a: unknown[]) => chain(mocks.offerFind(...a)) } }))
vi.mock('@/lib/companies/logo', () => ({ getCompanyLogoUrl: mocks.logo }))
vi.mock('@/features/sales-agent/services/commerce-service', () => ({ saleAreaOf: mocks.saleArea }))
vi.mock('@/features/sales-agent/services/portfolio-seller', () => ({ portfolioSeller: mocks.seller }))

import { Types } from 'mongoose'
import { SIMULATED_QUOTE_CODE, simulatedQuoteDocument } from '@/features/sales-agent/services/simulated-quote'
import { companyCtx } from '../../helpers/auth'

const DAY = 24 * 60 * 60 * 1000
const NOW = new Date('2026-10-19T13:00:00Z')
const OFFER = 'f0000000000000000000000f'
const CLIENT = new Types.ObjectId('c0000000000000000000000c')
const request = {
  itens: [{ productId: 'p1', nome: 'Meteor 350', sku: 'MET-350', unidade: 'un', ofertaId: OFFER, quantidade: 1, precoUnitario: 24000, precoTabela: 24990, subtotal: 24000, oferta: 'Semana Royal' }],
  total: 24000,
  economia: 990,
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.saleArea.mockResolvedValue({ filialId: 'b1', filialNome: 'Maringá Centro', uf: 'PR' })
  mocks.clientFindOne.mockReturnValue({ razaoSocial: 'Fernando Burgos Fernandes', documento: '12345678909' })
  mocks.offerFind.mockReturnValue([{ _id: new Types.ObjectId(OFFER), nome: 'Semana Royal', vigencia: { fim: new Date(NOW.getTime() + 3 * DAY + 3_600_000) } }])
  mocks.seller.mockResolvedValue({ id: 'u1', nome: 'Carlos Lima', telefone: '(44) 99999-0000', email: 'carlos@exemplo.com' })
  mocks.logo.mockResolvedValue('https://s3/logo.png')
})

describe('cotação do simulador com o conteúdo do PDF (mesmas regras do envio do agente)', () => {
  it('filial e UF da venda, cliente, item "SKU · nome", vendedor da carteira e validade limitada ao fim da oferta', async () => {
    const doc = await simulatedQuoteDocument({ ctx: companyCtx(['administrador']), clientId: CLIENT, contatoNome: 'Fernando', request, prazoDias: 10, now: NOW })
    expect(doc).toMatchObject({
      codigo: SIMULATED_QUOTE_CODE,
      logoUrl: 'https://s3/logo.png',
      filialNome: 'Maringá Centro',
      precosUf: 'PR',
      clienteNome: 'Fernando Burgos Fernandes',
      clienteDocumento: '123.456.789-09',
      contatoNome: 'Fernando',
      itens: [{ descricao: 'MET-350 · Meteor 350', unidade: 'un', quantidade: 1, precoTabela: 24990, precoUnitario: 24000, subtotal: 24000, ofertaNome: 'Semana Royal' }],
      total: 24000,
      economia: 990,
      validade: 'Válida até 22/10/2026',
      vendedor: { nome: 'Carlos Lima', telefone: '(44) 99999-0000', email: 'carlos@exemplo.com' },
    })
    expect(mocks.seller).toHaveBeenCalledWith(expect.objectContaining({ clientId: CLIENT, filialId: null }))
  })

  it('prazo dentro da oferta vale o configurado; sem prazo, vale o fim da oferta', async () => {
    const ctx = companyCtx(['administrador'])
    expect((await simulatedQuoteDocument({ ctx, clientId: CLIENT, contatoNome: 'F', request, prazoDias: 2, now: NOW })).validade).toBe('Válida até 21/10/2026')
    expect((await simulatedQuoteDocument({ ctx, clientId: CLIENT, contatoNome: 'F', request, prazoDias: null, now: NOW })).validade).toBe('Preços de oferta válidos até 22/10/2026')
  })

  it('cliente sem filial e sem vendedor na carteira: "Todas as UFs" fora do cabeçalho e rodapé só com a empresa', async () => {
    mocks.saleArea.mockResolvedValue({ filialId: null, filialNome: '', uf: '*' })
    mocks.seller.mockResolvedValue(null)
    const noOffer = { ...request, itens: [{ ...request.itens[0]!, ofertaId: null, oferta: null, precoTabela: 24000 }], economia: 0 }
    const doc = await simulatedQuoteDocument({ ctx: companyCtx(['administrador']), clientId: CLIENT, contatoNome: 'F', request: noOffer, prazoDias: null, now: NOW })
    expect(doc).toMatchObject({ filialNome: '', precosUf: null, validade: null, vendedor: { nome: '', telefone: '', email: '' } })
    expect(mocks.offerFind).not.toHaveBeenCalled()
  })
})
