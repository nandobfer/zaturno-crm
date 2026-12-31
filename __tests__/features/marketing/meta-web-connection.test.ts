import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Types } from 'mongoose'

const mocks = vi.hoisted(() => ({
  docs: [] as Record<string, unknown>[], create: vi.fn(), saved: vi.fn(), audit: vi.fn(), log: vi.fn(), publish: vi.fn(), departures: vi.fn(), get: vi.fn(), listHas: vi.fn(), send: vi.fn(),
  definitions: [] as Record<string, unknown>[], sites: [] as Record<string, unknown>[], forms: [] as Record<string, unknown>[], finalidades: ['atribuicao', 'compartilhamento'], turn: Promise.resolve() as Promise<unknown>, stage: vi.fn(),
}))
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: mocks.audit }))
vi.mock('@/lib/logger', () => ({ loggerFor: () => ({ info: mocks.log, warn: mocks.log, error: mocks.log }) }))
// Uma por vez, como a disputa pela configuração da empresa no banco.
vi.mock('@/lib/db/transaction', () => ({
  inTransaction: (run: (session: unknown) => Promise<unknown>) => {
    const result = mocks.turn.then(() => run(undefined))
    mocks.turn = result.catch(() => undefined)
    return result
  },
}))
vi.mock('@/lib/db/models/MarketingSettings', () => ({ MarketingSettings: { updateOne: vi.fn() } }))
vi.mock('@/features/marketing/conversions/services/activation-audit', () => ({ stageActivationAudit: mocks.stage, flushActivationAudits: vi.fn() }))
vi.mock('@/lib/crypto/secretBox', () => ({ isSecretBoxConfigured: () => true, encryptSecret: (value: string) => ({ cifrado: Buffer.from(value).toString('hex') }), decryptSecret: () => 'EAAG-token-publicitario-secreto' }))
vi.mock('@/lib/db/models/MarketingEventDefinition', () => ({ MarketingEventDefinition: { find: () => ({ sort: () => ({ lean: async () => mocks.definitions }) }) } }))
vi.mock('@/lib/db/models/MarketingSite', () => ({ MarketingSite: { find: () => ({ sort: () => ({ lean: async () => mocks.sites }) }) } }))
vi.mock('@/lib/db/models/MarketingForm', () => ({ MarketingForm: { find: () => ({ lean: async () => mocks.forms }) } }))
vi.mock('@/lib/db/models/MarketingMetaWebConnection', () => {
  const find = (where: { _id?: unknown; companyId: unknown }) => mocks.docs.filter((doc) => String(doc.companyId) === String(where.companyId) && (!where._id || String(doc._id) === String(where._id)))
  return {
    MarketingMetaWebConnection: {
      find: (where: never) => ({ sort: () => ({ lean: async () => find(where) }) }),
      findOne: (where: never) => ({ lean: async () => find(where)[0] ?? null }),
      findOneAndUpdate: (where: { _id: unknown; companyId: unknown; revisao: number }, change: { $set: object }) => ({
        lean: async () => {
          mocks.saved(where, change)
          const doc = find(where)[0]
          if (!doc || doc.revisao !== where.revisao) return null
          return Object.assign(doc, change.$set, { revisao: where.revisao + 1 })
        },
      }),
      updateOne: async (where: { _id: unknown; companyId: unknown; revisao: number }, change: { $set: object }) => {
        const doc = find(where).find((item) => item.revisao === where.revisao)
        if (doc) Object.assign(doc, change.$set)
        return { matchedCount: doc ? 1 : 0 }
      },
      create: mocks.create,
    },
  }
})
vi.mock('@/features/marketing/services/access', () => ({ assertCanConfigureMarketing: vi.fn(), assertCanManageSends: vi.fn(), assertCanReadSettings: vi.fn() }))
vi.mock('@/features/marketing/services/events', () => ({ publishMarketingUpdated: mocks.publish }))
vi.mock('@/features/marketing/services/settings-service', () => ({ marketingPlanAvailability: async () => ({ available: true, reason: null }) }))
vi.mock('@/features/marketing/conversions/services/availability', () => ({ marketingAvailability: async () => ({ impedimento: null, finalidades: mocks.finalidades }) }))
vi.mock('@/features/marketing/conversions/services/meta-departure', () => ({ awaitDepartures: mocks.departures }))
vi.mock('@/features/marketing/conversions/destinations/meta/graph-client', async (original) => ({ ...(await original<object>()), metaGet: mocks.get, metaListHas: mocks.listHas, sendMetaEvent: mocks.send }))

import { activateConnection, createConnection, getConnection, getConnectionOptions, listConnections, pauseConnection, reconnectConnection, revokeConnection, updateConnection } from '@/features/marketing/conversions/destinations/meta-web/connection-service'
import { webConnectionCreateSchema, webConnectionTestSchema } from '@/features/marketing/conversions/destinations/meta-web/schemas'
import { testConnection, verifyConnection } from '@/features/marketing/conversions/destinations/meta-web/verification-service'

/** Vínculo da Meta Ads (ZC-99): nasce em simulação, a credencial nunca volta e só a ativação explícita transmite. */

const TOKEN = 'EAAG-token-publicitario-secreto'
const companyId = new Types.ObjectId()
const [form, sale, siteA, siteB] = [0, 1, 2, 3].map(() => new Types.ObjectId())
const now = new Date('2026-12-31T12:00:00Z')
const ctxOf = (company = companyId) => ({ companyId: String(company), auth: { userId: 'u1', authId: 'a1' }, can: () => true }) as never
const mapping = (definitionId: Types.ObjectId, eventoMeta: string) => ({ eventoMeta, definitionId, desde: now, ate: null })
const connection = (extra = {}) => ({
  _id: new Types.ObjectId(), companyId, nome: 'Site', contaAnuncios: '55555', empresaMetaId: '88888', datasetId: '77777', credencial: { cifrado: 'x' }, credencialEm: now, siteIds: [siteA], semSite: false, pixel: { modo: 'existente', pixelId: '77777' },
  modo: 'simulacao', ativadaEm: null, atencao: null, verificacao: { em: now, aprovada: true, itens: [] }, ultimoTeste: null, mapeamentos: [mapping(form, 'Lead')], usadaEm: null, confirmacaoAtivacao: null, revisao: 4, updatedAt: now, ...extra,
})
const input = (extra = {}) => ({ revisao: 4, nome: 'Site', contaAnuncios: '55555', empresaMetaId: '88888', datasetId: '77777', siteIds: [String(siteA)], semSite: false, pixel: { modo: 'existente' as const, pixelId: '77777' }, mapeamentos: [{ eventoMeta: 'Lead', eventoId: String(form) }], ...extra })
const current = () => mocks.docs[0]!
const id = () => String(current()._id)
const refusal = (run: Promise<unknown>) => run.then(() => null, (error: { status: number; code: string; message: string }) => error)
const granted = { ok: true, data: { data: [{ permission: 'ads_management', status: 'granted' }] } }
const meta = (over: Record<string, unknown> = {}) =>
  mocks.get.mockImplementation(async (path: string) => {
    if (path === 'me/permissions') return over.permissoes ?? granted
    if (path.startsWith('act_')) return over.conta ?? { ok: true, data: { id: 'act_55555' } }
    return over.dataset ?? { ok: true, data: { id: '77777', owner_business: { id: '88888' } } }
  })

beforeEach(() => {
  vi.clearAllMocks()
  mocks.docs = [connection()]
  mocks.sites = [{ _id: siteA, nome: 'Loja', ativo: true }, { _id: siteB, nome: 'Blog', ativo: true }]
  mocks.forms = []
  mocks.definitions = [{ _id: form, nome: 'Formulário', acontecimento: 'submissao_site', referencia: `site:${String(siteA)}`, ativo: true }, { _id: sale, nome: 'Venda', acontecimento: 'venda', ativo: true }]
  mocks.finalidades = ['atribuicao', 'compartilhamento']
  mocks.listHas.mockResolvedValue({ ok: true, found: true })
  meta()
})

describe('cadastro e edição', () => {
  it('nasce em simulação e a credencial não volta em lugar nenhum', async () => {
    mocks.docs = []
    const { revisao: _revisao, ...fields } = input({ contaAnuncios: 'act_55555' })
    const dto = await createConnection(ctxOf(), webConnectionCreateSchema.parse({ ...fields, credencial: TOKEN }))
    expect(dto).toMatchObject({ modo: 'simulacao', contaAnuncios: '55555', credencialConfigurada: true, sites: [{ nome: 'Loja' }] })
    expect(mocks.create.mock.calls[0]![0].credencial).not.toBe(TOKEN)
    expect(JSON.stringify([dto, mocks.audit.mock.calls, mocks.log.mock.calls, mocks.publish.mock.calls])).not.toMatch(new RegExp(`${TOKEN}|cifrado`))
  })

  it('Purchase só para venda, e só referências da própria empresa', async () => {
    const save = (extra: object) => refusal(updateConnection(ctxOf(), id(), input(extra)))
    expect(await save({ mapeamentos: [{ eventoMeta: 'Purchase', eventoId: String(form) }] })).toMatchObject({ status: 422, code: 'META_EVENT_INCOMPATIBLE' })
    expect(await save({ mapeamentos: [{ eventoMeta: 'Lead', eventoId: String(sale) }] })).toMatchObject({ code: 'META_EVENT_INCOMPATIBLE' })
    expect(await save({ mapeamentos: [{ eventoMeta: 'Lead', eventoId: String(new Types.ObjectId()) }] })).toMatchObject({ code: 'META_EVENT_NOT_FOUND' })
    expect(await save({ siteIds: [String(new Types.ObjectId())] })).toMatchObject({ code: 'META_SITE_NOT_FOUND' })
    expect(mocks.saved).not.toHaveBeenCalled()
  })

  it('evento personalizado é aceito e a vigência do anterior é encerrada', async () => {
    await updateConnection(ctxOf(), id(), input({ mapeamentos: [{ eventoMeta: 'OrcamentoPedido', eventoId: String(form) }] }))
    expect(current().mapeamentos).toMatchObject([{ eventoMeta: 'Lead', ate: expect.any(Date) }, { eventoMeta: 'OrcamentoPedido', ate: null }])
  })

  it('trocar o conjunto de dados ou a credencial de quem transmite pausa e exige verificar de novo', async () => {
    mocks.docs = [connection({ modo: 'transmissao', ativadaEm: now })]
    expect(await updateConnection(ctxOf(), id(), input({ datasetId: '99999', pixel: { modo: 'ausente', pixelId: null } }))).toMatchObject({ modo: 'pausado', verificacao: null, ativadaEm: null })
    mocks.docs = [connection({ modo: 'transmissao', ativadaEm: now })]
    expect(await reconnectConnection(ctxOf(), id(), { revisao: 4, credencial: TOKEN })).toMatchObject({ modo: 'pausado', verificacao: null })
    expect(mocks.departures).toHaveBeenCalledTimes(2)
  })

  it('revisão antiga é recusada e vínculo de outra empresa não existe', async () => {
    expect(await refusal(updateConnection(ctxOf(), id(), input({ revisao: 3 })))).toMatchObject({ status: 409, code: 'META_CONNECTION_CONFLICT' })
    expect(await refusal(getConnection(ctxOf(new Types.ObjectId()), id()))).toMatchObject({ status: 404 })
    expect(await listConnections(ctxOf(new Types.ObjectId()))).toEqual([])
  })

  it('as opções trazem a sugestão de cada evento', async () => {
    expect((await getConnectionOptions(ctxOf())).eventos).toMatchObject([{ sugestao: 'Lead', formulario: true, compra: false }, { sugestao: 'Purchase', compra: true }])
  })
})

describe('ativação', () => {
  it('sem pendências, transmite a partir de agora', async () => {
    const start = Date.now()
    const dto = await activateConnection(ctxOf(), id(), 4, null)
    expect(dto.modo).toBe('transmissao')
    expect(new Date(dto.ativadaEm!).getTime()).toBeGreaterThanOrEqual(start)
  })

  it.each([
    ['sem verificação', { verificacao: null }, 'Verifique'],
    ['formulário sem site', { siteIds: [] }, 'Escolha os sites'],
    ['Pixel de outro conjunto de dados', { pixel: { modo: 'existente', pixelId: '11111' } }, 'Pixel'],
    ['sem eventos', { mapeamentos: [] }, 'Ligue ao menos um evento'],
  ])('%s impede', async (_caso, extra, texto) => {
    mocks.docs = [connection(extra)]
    const error = await refusal(activateConnection(ctxOf(), id(), 4, null))
    expect(error).toMatchObject({ status: 422, code: 'META_CONNECTION_PENDING' })
    expect(error!.message).toContain(texto)
  })

  it('o mesmo evento no mesmo site só pode ser transmitido por um vínculo', async () => {
    const other = connection({ nome: 'Outro', datasetId: '99999', modo: 'transmissao' })
    mocks.docs = [connection(), other]
    expect((await refusal(activateConnection(ctxOf(), id(), 4, null)))!.message).toContain('“Outro”')
    other.siteIds = [siteB]
    expect(await activateConnection(ctxOf(), id(), 4, null)).toMatchObject({ modo: 'transmissao' })
  })

  it('vendas em sites diferentes convivem, mas só um vínculo recebe as de leads sem site', async () => {
    const sales = { mapeamentos: [mapping(sale, 'Purchase')] }
    const other = connection({ ...sales, nome: 'Outro', datasetId: '99999', modo: 'transmissao', siteIds: [siteB], semSite: true })
    mocks.docs = [connection({ ...sales, semSite: true }), other]
    const error = await refusal(activateConnection(ctxOf(), id(), 4, null))
    expect(error).toMatchObject({ status: 422, code: 'META_CONNECTION_PENDING' })
    expect(error!.message).toMatch(/sem site de origem já vão para “Outro”/)
    current().semSite = false
    expect(await activateConnection(ctxOf(), id(), 4, null)).toMatchObject({ modo: 'transmissao', semSite: false })
    // Transmitindo, também não passa a disputar por uma edição.
    const edit = input({ revisao: 5, semSite: true, mapeamentos: [{ eventoMeta: 'Purchase', eventoId: String(sale) }] })
    expect(await refusal(updateConnection(ctxOf(), id(), edit))).toMatchObject({ code: 'META_CONNECTION_PENDING' })
  })

  it('dois eventos com a mesma regra, ou o formulário e o site dele, são o mesmo fato', async () => {
    const [copy, formId] = [new Types.ObjectId(), new Types.ObjectId()]
    mocks.definitions.push({ _id: copy, nome: 'Contato', acontecimento: 'submissao_site', referencia: `form:${String(formId)}`, ativo: true })
    mocks.forms = [{ _id: formId, siteId: siteA }]
    mocks.docs = [connection(), connection({ nome: 'Outro', datasetId: '99999', modo: 'transmissao', mapeamentos: [mapping(copy, 'Lead')] })]
    expect((await refusal(activateConnection(ctxOf(), id(), 4, null)))!.message).toContain('“Outro”')
  })

  it('dois vínculos do mesmo site e evento ao mesmo tempo: um ativa, o outro recebe conflito', async () => {
    mocks.docs = [connection(), connection({ nome: 'Outro', datasetId: '99999', pixel: { modo: 'ausente', pixelId: null } })]
    const results = await Promise.all(mocks.docs.map((doc) => refusal(activateConnection(ctxOf(), String(doc._id), 4, null))))
    expect(results.filter((item) => item === null)).toHaveLength(1)
    expect(results.find((item) => item !== null)).toMatchObject({ status: 409, code: 'META_CONNECTION_CONFLICT' })
    expect(mocks.docs.filter((doc) => doc.modo === 'transmissao')).toHaveLength(1)
    expect(mocks.stage).toHaveBeenCalledTimes(1)
  })

  it('confirmação já usada não ativa', async () => {
    mocks.saved.mockImplementationOnce(() => { throw Object.assign(new Error('x'), { code: 1 }) })
    await expect(activateConnection(ctxOf(), id(), 4, 'prova')).rejects.toThrow()
    expect(mocks.saved.mock.calls[0]![0]).toMatchObject({ 'confirmacaoAtivacao.hash': 'prova', 'confirmacaoAtivacao.revisao': 4 })
    expect(current().modo).toBe('simulacao')
  })
})

describe('pausa e revogação', () => {
  it('pausar espera as chamadas já autorizadas', async () => {
    mocks.docs = [connection({ modo: 'transmissao', ativadaEm: now })]
    expect(await pauseConnection(ctxOf(), id(), 4)).toMatchObject({ modo: 'pausado', ativadaEm: null })
    expect(mocks.departures).toHaveBeenCalledWith(companyId, { conexaoId: current()._id })
  })

  it('revogar apaga a credencial e não tem volta', async () => {
    expect(await revokeConnection(ctxOf(), id(), 4)).toMatchObject({ modo: 'revogado', credencialConfigurada: false, pendencias: [] })
    expect(current().credencial).toBeNull()
    const revisao = current().revisao as number
    for (const run of [activateConnection(ctxOf(), id(), revisao, null), reconnectConnection(ctxOf(), id(), { revisao, credencial: TOKEN }), updateConnection(ctxOf(), id(), input({ revisao })), verifyConnection(ctxOf(), id())])
      expect(await refusal(run)).toMatchObject({ status: 409, code: 'META_CONNECTION_REVOKED' })
  })
})

describe('verificação', () => {
  const results = async () => Object.fromEntries((await verifyConnection(ctxOf(), id())).verificacao!.itens.map((item) => [item.chave, item.resultado]))

  it('confere conta, conjunto de dados, dono, associação, permissão e Pixel', async () => {
    expect(await results()).toEqual({ conta_anuncios: 'ok', conjunto_dados: 'ok', empresa: 'ok', associacao: 'ok', permissoes: 'ok', pixel: 'ok' })
    expect(current().verificacao).toMatchObject({ aprovada: true })
  })

  it('ler o conjunto de dados não basta: sem associação ou com outro dono, reprova', async () => {
    mocks.listHas.mockResolvedValue({ ok: true, found: false })
    meta({ dataset: { ok: true, data: { id: '77777', owner_business: { id: '99999' } } } })
    expect(await results()).toMatchObject({ conjunto_dados: 'ok', associacao: 'divergente', empresa: 'divergente' })
    expect(current().atencao).toMatchObject({ codigo: 'associacao_invalida' })
  })

  it('dono omitido pela Meta fica não comprovado, sem acusar divergência', async () => {
    meta({ dataset: { ok: true, data: { id: '77777' } } })
    expect(await results()).toMatchObject({ empresa: 'nao_comprovado' })
    expect(current()).toMatchObject({ atencao: null, verificacao: { aprovada: false } })
  })

  it('credencial recusada e permissão ausente têm avisos próprios; quem transmitia é pausado', async () => {
    mocks.docs = [connection({ modo: 'transmissao', ativadaEm: now })]
    meta({ permissoes: { ok: true, data: { data: [{ permission: 'ads_read', status: 'declined' }] } } })
    expect(await verifyConnection(ctxOf(), id())).toMatchObject({ modo: 'pausado', atencao: { codigo: 'permissao_negada' } })
    const invalid = { ok: false, falha: 'credencial', esperarMs: null }
    meta({ permissoes: invalid, conta: invalid, dataset: invalid })
    expect(await verifyConnection(ctxOf(), id())).toMatchObject({ atencao: { codigo: 'credencial_invalida' } })
  })

  it('indisponibilidade ou resposta malformada não muda nada', async () => {
    meta({ conta: { ok: false, falha: 'ambiguo', esperarMs: null } })
    expect(await refusal(verifyConnection(ctxOf(), id()))).toMatchObject({ status: 502 })
    meta({ permissoes: { ok: true, data: {} } })
    expect(await refusal(verifyConnection(ctxOf(), id()))).toMatchObject({ status: 502 })
    expect(mocks.saved).not.toHaveBeenCalled()
  })
})

describe('teste externo', () => {
  const test = { revisao: 4, codigoTeste: 'TEST123', eventoMeta: 'Lead', ciente: true as const }

  it('manda só dados fictícios, com o código, e não ativa', async () => {
    mocks.send.mockResolvedValue({ ok: true, data: { events_received: 1 } })
    expect(await testConnection(ctxOf(), id(), test)).toMatchObject({ resultado: 'recebido', conexao: { modo: 'simulacao', revisao: 4 } })
    const [dataset, , event, code] = mocks.send.mock.calls[0]!
    expect([dataset, code]).toEqual(['77777', 'TEST123'])
    expect(event).toMatchObject({ event_name: 'Lead', event_source_url: 'https://example.com/teste-zaturno' })
  })

  it('exige a ciência e o vínculo verificado', async () => {
    expect(webConnectionTestSchema.safeParse({ ...test, ciente: false }).success).toBe(false)
    mocks.docs = [connection({ verificacao: null })]
    expect(await refusal(testConnection(ctxOf(), id(), test))).toMatchObject({ status: 422 })
    expect(mocks.send).not.toHaveBeenCalled()
  })
})
