import { beforeEach, describe, it, expect, vi } from 'vitest'
import { Types } from 'mongoose'
import { enqueueStages } from '@/features/marketing/conversions/destinations/meta-conversion-leads/enqueue'
import { registerReuse } from '@/features/marketing/conversions/destinations/meta-conversion-leads/reuse'
const mocks = vi.hoisted(() => ({ connections: vi.fn(), receipts: vi.fn(), forms: vi.fn(), create: vi.fn(), register: vi.fn(), versions: vi.fn() }))
vi.mock('@/lib/db/models/MarketingMetaConversionLeadsConnection', () => ({
  MarketingMetaConversionLeadsConnection: { find: mocks.connections, exists: () => ({ session: async () => true }) },
}))
vi.mock('@/lib/db/models/MarketingMetaReceipt', () => ({ MarketingMetaReceipt: { find: mocks.receipts } }))
vi.mock('@/lib/db/models/MarketingMetaForm', () => ({ MarketingMetaForm: { find: mocks.forms } }))
vi.mock('@/lib/db/models/MarketingConversionDelivery', () => ({ MarketingConversionDelivery: { create: mocks.create } }))
vi.mock('@/lib/db/models/MarketingEventVersion', () => ({ MarketingEventVersion: { find: mocks.versions } }))
vi.mock('@/features/marketing/conversions/services/occurrence-service', () => ({ registerOccurrence: mocks.register }))
const oid = () => new Types.ObjectId(),
  companyId = oid(),
  definitionId = oid(),
  lead = { _id: oid(), companyId },
  at = new Date(),
  form = { _id: oid(), pageId: '1', formId: '2' },
  receipt = { ...form, _id: oid() }
const fact = {
  companyId,
  conversionId: oid(),
  lead,
  acontecimento: 'criacao_lead' as const,
  referencia: null,
  caminho: 'meta_lead_ads',
  versoes: [],
  ocorridaEm: at,
  revisao: 1,
  eventos: [{ definitionId, versao: 1, nome: 'Recebido' }],
}
const connection = {
  _id: oid(),
  modo: 'transmissao',
  ativadaEm: at,
  inicio: at,
  datasetId: '1234',
  configuracao: 3,
  formularios: [String(form._id)],
  etapas: [{ eventoId: String(definitionId), acontecimento: 'criacao_lead', nome: 'Lead' }],
}
const query = (value: unknown) => ({ lean: async () => value })
beforeEach(() => {
  vi.clearAllMocks()
  mocks.connections.mockReturnValue(query([connection]))
  mocks.receipts.mockReturnValue(query([receipt]))
  mocks.forms.mockReturnValue(query([form]))
})
describe('Registro durável por destino', () => {
  it('guarda o vínculo e a versão na entrega sem copiar o identificador da Meta', async () => {
    await enqueueStages(fact, at)
    const row = mocks.create.mock.calls[0]![0][0]
    expect(row).toMatchObject({
      companyId,
      modo: 'transmissao',
      canal: 'meta_conversion_leads',
      conexaoId: connection._id,
      situacao: 'pendente',
      formularioMeta: { receiptId: receipt._id, etapa: 'Lead', configuracao: 3 },
    })
    expect(row.destino).toContain('meta_conversion_leads:')
    expect(row).not.toHaveProperty('leadgenId')
    expect(mocks.receipts.mock.calls[0]![0]).toMatchObject({ companyId, leadId: lead._id, criado: true })
  })
  it('não captura uma submissão do canal de sites', async () => {
    await enqueueStages({ ...fact, acontecimento: 'submissao_site' }, at)
    expect(mocks.connections).not.toHaveBeenCalled()
    expect(mocks.create).not.toHaveBeenCalled()
  })
  it.each(['inbound', 'formulario', 'manual'])('ignora a criação por %s', async (caminho) => {
    await enqueueStages({ ...fact, caminho }, at)
    expect(mocks.connections).not.toHaveBeenCalled()
    expect(mocks.create).not.toHaveBeenCalled()
  })
  it.each([{ modo: 'pausado' }, { ativadaEm: new Date(+at + 1) }, { inicio: new Date(+at + 1) }, { formularios: ['outro'] }])(
    'não captura fatos fora da vigência ou do formulário %j',
    async (change) => {
      mocks.connections.mockReturnValue(query([{ ...connection, ...change }]))
      await enqueueStages(fact, at)
      expect(mocks.create).not.toHaveBeenCalled()
    },
  )
  it('exclui da transmissão os recebimentos usados em teste', async () => {
    mocks.receipts.mockReturnValue(query([{ ...receipt, testeExterno: true }]))
    await enqueueStages(fact, at)
    expect(mocks.create).not.toHaveBeenCalled()
  })
  it('separa a nova entrada pelo recebimento e pelo instante de vínculo', async () => {
    mocks.versions.mockReturnValue(query([{ definitionId, ativo: true, acontecimento: 'criacao_lead', inicio: at, fim: null }]))
    const args = [lead, receipt._id, at, form, { now: new Date(+at + 5000) }] as unknown as Parameters<typeof registerReuse>
    await registerReuse(...args)
    const input = mocks.register.mock.calls[0]![0]
    expect(input).toMatchObject({ ocorridaEm: at, referencia: `meta-lead:${receipt._id}`, lead })
    await enqueueStages({ ...fact, ...input }, at)
    expect(mocks.receipts.mock.calls[0]![0]._id).toBe(String(receipt._id))
    expect(mocks.create).toHaveBeenCalledOnce()
  })
})
