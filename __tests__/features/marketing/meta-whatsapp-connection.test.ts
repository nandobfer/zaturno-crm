import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Types } from 'mongoose'

const mocks = vi.hoisted(() => ({
  departures: vi.fn(), doc: null as Record<string, unknown> | null, saved: vi.fn(), create: vi.fn(), touch: vi.fn(), audit: vi.fn(), log: vi.fn(), publish: vi.fn(), get: vi.fn(), listHas: vi.fn(), send: vi.fn(),
  numbers: [] as Record<string, unknown>[], definitions: [] as Record<string, unknown>[], availability: { impedimento: null as string | null, finalidades: ['atribuicao', 'compartilhamento'] },
}))
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: mocks.audit }))
vi.mock('@/lib/logger', () => ({ loggerFor: () => ({ info: mocks.log, warn: mocks.log, error: mocks.log }) }))
vi.mock('@/lib/crypto/secretBox', () => ({ isSecretBoxConfigured: () => true, encryptSecret: (value: string) => ({ cifrado: Buffer.from(value).toString('hex') }), decryptSecret: () => TOKEN }))
vi.mock('@/lib/db/models/MarketingEventDefinition', () => ({ MarketingEventDefinition: { find: () => ({ sort: () => ({ lean: async () => mocks.definitions }) }) } }))
vi.mock('@/lib/db/models/MarketingMetaWhatsAppConnection', () => ({
  MarketingMetaWhatsAppConnection: {
    findOne: (where: { companyId: unknown }) => ({ lean: async () => (mocks.doc && String(mocks.doc.companyId) === String(where.companyId) ? mocks.doc : null) }),
    findOneAndUpdate: (where: { revisao: number }, change: { $set: object }) => ({
      lean: async () => {
        mocks.saved(where, change)
        if (!mocks.doc || mocks.doc.revisao !== where.revisao) return null
        mocks.doc = { ...mocks.doc, ...change.$set, revisao: where.revisao + 1 }
        return mocks.doc
      },
    }),
    create: mocks.create,
    updateOne: mocks.touch,
  },
}))
vi.mock('@/features/whatsapp/numbers/directory', () => ({ findSendingNumber: async (_company: string, id: string) => mocks.numbers.find((item) => item.id === id) ?? null, listSendingNumbers: async () => mocks.numbers }))
vi.mock('@/features/marketing/services/access', () => ({ assertCanConfigureMarketing: vi.fn(), assertCanManageSends: vi.fn(), assertCanReadSettings: vi.fn() }))
vi.mock('@/features/marketing/services/events', () => ({ publishMarketingUpdated: mocks.publish }))
vi.mock('@/features/marketing/services/settings-service', () => ({ marketingPlanAvailability: async () => ({ available: true, reason: null }) }))
vi.mock('@/features/marketing/conversions/services/availability', () => ({ marketingAvailability: async () => mocks.availability }))
vi.mock('@/features/marketing/conversions/destinations/meta-whatsapp/graph-client', async (original) => ({ ...(await original<object>()), metaGet: mocks.get, metaListHas: mocks.listHas, sendMetaEvent: mocks.send }))

vi.mock('@/features/marketing/conversions/services/meta-departure', () => ({ awaitDepartures: mocks.departures }))

import { activateConnection, createConnection, getConnection, nextMappings, pauseConnection, reconnectConnection, updateConnection } from '@/features/marketing/conversions/destinations/meta-whatsapp/connection-service'
import { connectionCreateSchema } from '@/features/marketing/conversions/destinations/meta-whatsapp/schemas'
import { testConnection, verifyConnection } from '@/features/marketing/conversions/destinations/meta-whatsapp/verification-service'

/** Vínculo com a Meta (ZC-100): nasce em simulação, a credencial nunca volta e só a ativação explícita transmite. */

const TOKEN = 'EAAG-token-publicitario-secreto'
const companyId = new Types.ObjectId()
const [numberId, otherNumberId, sale, column] = [0, 1, 2, 3].map(() => new Types.ObjectId())
const now = new Date('2026-12-31T12:00:00Z')
const ctxOf = (company = companyId) => ({ companyId: String(company), auth: { userId: 'u1', authId: 'a1' }, can: () => true }) as never
const number = (id: Types.ObjectId, extra = {}) => ({ id: String(id), canal: 'meta', ativo: true, titulo: 'Vendas', number: { _id: id, wabaId: 'w1', phoneNumberId: 'p1' }, ...extra })
const checked = (aprovada = true) => ({ em: now, aprovada, itens: [] })
const active = (extra = {}) => ({
  _id: new Types.ObjectId(), companyId, nome: 'Matriz', whatsappNumberId: numberId, wabaId: 'w1', contaAnuncios: '55555', datasetId: '77777', credencial: { cifrado: 'x' }, credencialEm: now, modo: 'transmissao', ativadaEm: now, atencao: null,
  verificacao: checked(), ultimoTeste: null, mapeamentos: [{ eventoMeta: 'Purchase', definitionId: sale, desde: now, ate: null }], usadaEm: null, revisao: 4, updatedAt: now, ...extra,
})
const input = (extra = {}) => ({ revisao: 4, nome: 'Matriz', whatsappNumberId: String(numberId), contaAnuncios: '55555', datasetId: '77777', mapeamentos: [{ eventoMeta: 'Purchase' as const, eventoId: String(sale) }], ...extra })
const id = () => String(mocks.doc!._id)
const metaConfirms = () => {
  mocks.get.mockImplementation(async (path: string) => {
    if (path === 'me/permissions') return { ok: true, data: { data: [{ permission: 'whatsapp_business_management', status: 'granted' }, { permission: 'whatsapp_business_manage_events', status: 'granted' }] } }
    return { ok: true, data: { id: '77777' } }
  })
  mocks.listHas.mockResolvedValue({ ok: true, found: true })
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.touch.mockResolvedValue({ matchedCount: 1 })
  mocks.doc = active()
  mocks.numbers = [number(numberId), number(otherNumberId)]
  mocks.definitions = [{ _id: sale, nome: 'Venda', acontecimento: 'venda', ativo: true }, { _id: column, nome: 'Negociação', acontecimento: 'entrada_coluna', ativo: true }]
  mocks.availability = { impedimento: null, finalidades: ['atribuicao', 'compartilhamento'] }
  metaConfirms()
})

describe('cadastro', () => {
  it('nasce em simulação, com a conta do próprio número, e a credencial não volta em lugar nenhum', async () => {
    const data = connectionCreateSchema.parse({ nome: 'Matriz', whatsappNumberId: String(numberId), contaAnuncios: 'act_55555', datasetId: '77777', mapeamentos: input().mapeamentos, credencial: TOKEN })
    const dto = await createConnection(ctxOf(), data)
    expect(dto).toMatchObject({ modo: 'simulacao', wabaId: 'w1', contaAnuncios: '55555', credencialConfigurada: true, ativadaEm: null })
    expect(mocks.create.mock.calls[0]![0].credencial).not.toBe(TOKEN)
    expect(JSON.stringify([dto, mocks.audit.mock.calls, mocks.log.mock.calls, mocks.publish.mock.calls])).not.toMatch(new RegExp(`${TOKEN}|cifrado`))
  })

  it('evento incompatível e número desativado são recusados no campo', async () => {
    const wrong = input({ mapeamentos: [{ eventoMeta: 'Purchase', eventoId: String(column) }] })
    await expect(updateConnection(ctxOf(), id(), wrong)).rejects.toMatchObject({ status: 422, code: 'META_EVENT_INCOMPATIBLE' })
    mocks.numbers = [number(numberId, { ativo: false })]
    await expect(updateConnection(ctxOf(), id(), input())).rejects.toMatchObject({ code: 'META_NUMBER_INACTIVE' })
  })

  it('outra empresa não encontra o vínculo', async () => {
    await expect(getConnection(ctxOf(new Types.ObjectId()), id())).rejects.toMatchObject({ status: 404 })
  })
})

describe('edição e reconexão', () => {
  it('só o nome não interrompe; trocar um ativo apaga a verificação e pausa', async () => {
    expect(await updateConnection(ctxOf(), id(), input({ nome: 'Loja' }))).toMatchObject({ modo: 'transmissao', verificacao: { aprovada: true }, revisao: 5 })
    expect(await updateConnection(ctxOf(), id(), input({ revisao: 5, datasetId: '88888' }))).toMatchObject({ modo: 'pausado', ativadaEm: null, verificacao: null })
  })

  it('a edição sobre uma revisão antiga é recusada', async () => {
    await expect(updateConnection(ctxOf(), id(), input({ revisao: 3 }))).rejects.toMatchObject({ status: 409, code: 'META_CONNECTION_CONFLICT' })
    expect(mocks.saved).not.toHaveBeenCalled()
  })

  it('reconectar limpa a atenção e não religa a transmissão', async () => {
    mocks.doc = active({ atencao: { codigo: 'credencial_invalida', em: now } })
    const dto = await reconnectConnection(ctxOf(), id(), { revisao: 4, credencial: TOKEN })
    expect(dto).toMatchObject({ modo: 'pausado', atencao: null, verificacao: null })
    expect(JSON.stringify([dto, mocks.audit.mock.calls])).not.toContain(TOKEN)
  })

  it('o mapeamento retirado ganha fim, o novo começa agora e o mantido preserva a vigência', () => {
    const before = [{ eventoMeta: 'Purchase' as const, definitionId: sale!, desde: new Date(0), ate: null }]
    expect(nextMappings(before, input().mapeamentos, now)).toEqual(before)
    const swapped = nextMappings(before, [{ eventoMeta: 'QualifiedLead', eventoId: String(column) }], now)
    expect(swapped).toMatchObject([{ desde: new Date(0), ate: now }, { eventoMeta: 'QualifiedLead', desde: now, ate: null }])
  })
})

describe('ativação e pausa', () => {
  it('exige tudo resolvido e lista o que falta', async () => {
    mocks.doc = active({ modo: 'simulacao', ativadaEm: null, verificacao: null, mapeamentos: [] })
    mocks.availability = { impedimento: null, finalidades: ['atribuicao'] }
    const error = await activateConnection(ctxOf(), id(), 4, null).catch((reason) => reason)
    expect(error).toMatchObject({ status: 422, code: 'META_CONNECTION_PENDING' })
    expect(error.details.pendencias).toHaveLength(3)
    expect(mocks.saved).not.toHaveBeenCalled()
  })

  it('pausar, reconectar e repetir a pausa só concluem depois das chamadas já autorizadas', async () => {
    for (const change of [() => pauseConnection(ctxOf(), id(), 4), () => reconnectConnection(ctxOf(), id(), { revisao: 5, credencial: TOKEN }), () => pauseConnection(ctxOf(), id(), 6)]) {
      let finish = () => {}
      let done = false
      mocks.departures.mockImplementationOnce(() => new Promise<void>((resolve) => { finish = resolve }))
      const pending = change().then(() => { done = true })
      await vi.waitFor(() => expect(mocks.departures).toHaveBeenCalled())
      expect(mocks.departures.mock.calls[0]).toEqual([companyId, { conexaoId: mocks.doc!._id }])
      await new Promise((resolve) => setTimeout(resolve, 5))
      // A mudança já está gravada, então nada novo sai; a resposta ainda espera.
      expect([mocks.doc!.modo, done]).toEqual(['pausado', false])
      finish()
      await pending
      mocks.departures.mockClear()
    }
  })

  it('vale a partir de agora; pausar interrompe', async () => {
    mocks.doc = active({ modo: 'simulacao', ativadaEm: null })
    expect(await activateConnection(ctxOf(), id(), 4, null, now)).toMatchObject({ modo: 'transmissao', ativadaEm: now.toISOString() })
    expect(await pauseConnection(ctxOf(), id(), 5)).toMatchObject({ modo: 'pausado', ativadaEm: null })
  })
})

describe('verificação e teste', () => {
  it('confirmada, não ativa a simulação', async () => {
    mocks.doc = active({ modo: 'simulacao', ativadaEm: null, verificacao: null })
    expect(await verifyConnection(ctxOf(), id())).toMatchObject({ modo: 'simulacao', atencao: null, verificacao: { aprovada: true } })
  })

  it('o que a Meta não deixa confirmar não aprova; o divergente pede atenção e pausa', async () => {
    mocks.listHas.mockImplementation(async (path: string) => (path.startsWith('act_') ? { ok: false, falha: 'permissao', esperarMs: null } : { ok: true, found: true }))
    expect(await verifyConnection(ctxOf(), id())).toMatchObject({ modo: 'pausado', atencao: null, verificacao: { aprovada: false } })
    mocks.doc = active()
    mocks.listHas.mockResolvedValue({ ok: true, found: false })
    expect(await verifyConnection(ctxOf(), id())).toMatchObject({ modo: 'pausado', atencao: { codigo: 'associacao_invalida' } })
  })

  it('Meta fora do ar não muda nada', async () => {
    mocks.get.mockResolvedValue({ ok: false, falha: 'ambiguo', esperarMs: null })
    await expect(verifyConnection(ctxOf(), id())).rejects.toMatchObject({ status: 502 })
    expect(mocks.saved).not.toHaveBeenCalled()
  })

  it('o teste usa clique fictício e o código informado, sem mudar o modo', async () => {
    mocks.doc = active({ modo: 'simulacao', ativadaEm: null })
    mocks.send.mockResolvedValue({ ok: true, data: { events_received: 1 } })
    expect(await testConnection(ctxOf(), id(), { revisao: 4, codigoTeste: 'TEST123', eventoMeta: 'Purchase' })).toMatchObject({ resultado: 'recebido', conexao: { modo: 'simulacao' } })
    const [, , event, code] = mocks.send.mock.calls[0]!
    expect([event.user_data.ctwa_clid, code]).toEqual(['teste_zaturno', 'TEST123'])
    mocks.doc = active({ verificacao: null })
    await expect(testConnection(ctxOf(), id(), { revisao: 4, codigoTeste: 'TEST123', eventoMeta: 'Purchase' })).rejects.toMatchObject({ status: 422 })
    expect(mocks.send).toHaveBeenCalledTimes(1)
  })

  it('o destino trocado antes do teste impede a chamada; durante ela, o resultado não vai para o novo', async () => {
    const request = { revisao: 4, codigoTeste: 'TEST123', eventoMeta: 'Purchase' as const }
    mocks.doc = active({ revisao: 5, datasetId: '88888' })
    await expect(testConnection(ctxOf(), id(), request)).rejects.toMatchObject({ status: 409, code: 'META_CONNECTION_CONFLICT' })
    expect(mocks.send).not.toHaveBeenCalled()
    mocks.doc = active()
    mocks.send.mockResolvedValue({ ok: true, data: { events_received: 1 } })
    mocks.touch.mockResolvedValue({ matchedCount: 0 })
    await expect(testConnection(ctxOf(), id(), request)).rejects.toMatchObject({ status: 409, code: 'META_CONNECTION_CONFLICT' })
    expect(mocks.touch.mock.calls[0]![0]).toMatchObject({ revisao: 4 })
    expect(mocks.audit).not.toHaveBeenCalled()
  })
})
