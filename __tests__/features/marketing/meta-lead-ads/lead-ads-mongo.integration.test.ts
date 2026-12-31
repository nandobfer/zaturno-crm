import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import mongoose, { Types } from 'mongoose'
import { toRoleLike } from '@nandobfer/perfix'

/**
 * Formulários da Meta contra um MongoDB REAL (ZC-96): repetição, corrida, rodízio e retomada dependem do banco. Só roda
 * com `MONGODB_TEST_URI` (replica set, por causa da transação); usa um banco descartável e apaga-o ao final.
 */
const URI = process.env.MONGODB_TEST_URI
const mocks = vi.hoisted(() => ({ read: vi.fn(), form: vi.fn(), publish: vi.fn(), company: vi.fn(), trigger: vi.fn(), facts: [] as string[], policy: null as unknown, eligible: new Set<string>(), finalidades: ['atribuicao'] as string[] }))

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/logger', () => ({ loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }), logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: vi.fn() }))
vi.mock('@/lib/pusher/channels', async (original) => ({ ...(await original<object>()), publishCompanyEvent: mocks.company, publishToChannels: mocks.publish }))
vi.mock('@/lib/pusher/server', () => ({ isPusherServerConfigured: async () => true, pusher: { trigger: mocks.trigger } }))
vi.mock('@/lib/after-response', () => ({ runAfterResponse: vi.fn() }))
vi.mock('@/features/marketing/services/settings-service', async (original) => ({
  ...(await original<object>()),
  loadMarketingSettings: async () => ({ ativo: true, ativadoEm: new Date(0), finalidades: mocks.finalidades, textos: [] }),
  marketingPlanAvailability: async () => ({ available: true, reason: null }),
}))
vi.mock('@/features/users/services/company-members', async (original) => ({ ...(await original<object>()), isCompanyMember: async (_: string, id: string) => mocks.eligible.has(id) }))
vi.mock('@/features/conversations/services/seller-eligibility', async (original) => ({ ...(await original<object>()), receivingScope: async () => 'global' }))
vi.mock('@/features/marketing/meta-lead-ads/graph/api', async (original) => ({ ...(await original<object>()), readSubmission: mocks.read, readForm: mocks.form, unsubscribeLeadgen: async () => ({ ok: true, data: true }) }))
vi.mock('@/features/marketing/services/policy-service', async (original) => ({ ...(await original<object>()), getRetentionPolicy: async () => mocks.policy }))
vi.mock('@/lib/analytics/metrics', async (original) => {
  const real = await original<typeof import('@/lib/analytics/metrics')>()
  return {
    ...real,
    countLeadAds: (fact: never) => (mocks.facts.push(fact), real.countLeadAds(fact)),
    observeLeadAdsOpportunity: (criado: boolean, seconds: number) => (mocks.facts.push(criado ? 'criado' : 'reaproveitado'), real.observeLeadAdsOpportunity(criado, seconds)),
  }
})

import { Client } from '@/lib/db/models/Client'
import { Company } from '@/lib/db/models/Company'
import { Contact } from '@/lib/db/models/Contact'
import { Conversation } from '@/lib/db/models/Conversation'
import { ConversationEvent } from '@/lib/db/models/ConversationEvent'
import { Lead } from '@/lib/db/models/Lead'
import { LeadEvent } from '@/lib/db/models/LeadEvent'
import { MarketingConsent } from '@/lib/db/models/MarketingConsent'
import { MarketingEvidence } from '@/lib/db/models/MarketingEvidence'
import { MarketingInteraction } from '@/lib/db/models/MarketingInteraction'
import { MarketingMetaForm } from '@/lib/db/models/MarketingMetaForm'
import { MarketingMetaPage } from '@/lib/db/models/MarketingMetaPage'
import { MarketingMetaReceipt } from '@/lib/db/models/MarketingMetaReceipt'
import { marketingOriginMigration } from '@/lib/db/migrations/marketing-origin'
import { marketingMetaLeadAdsMigration } from '@/lib/db/migrations/marketing-meta-lead-ads'
import { encryptSecret } from '@/lib/crypto/secretBox'
import type { CompanyContext } from '@/lib/auth/context'
import { MarketingConversion } from '@/lib/db/models/MarketingConversion'
import { MarketingConversionDelivery } from '@/lib/db/models/MarketingConversionDelivery'
import { MarketingEventVersion } from '@/lib/db/models/MarketingEventVersion'
import { linkContact } from '@/features/conversations/services/conversation-service'
import { runConversionsRoutine } from '@/features/marketing/conversions/services/conversion-processor'
import { registerConsent } from '@/features/marketing/services/consent-service'
import { FACTORY_POLICY } from '@/features/marketing/utils/expiration'
import { LEAD_ADS } from '@/features/marketing/meta-lead-ads/constants'
import { configureForm, getForm, listForms, simulateForm } from '@/features/marketing/meta-lead-ads/services/form-service'
import { eraseContactMarketing } from '@/features/marketing/services/privacy-service'
import { storeSubmission } from '@/features/marketing/meta-lead-ads/services/intake-service'
import { expireReceipts, processReceiptById, runLeadAdsQueue } from '@/features/marketing/meta-lead-ads/services/processing'
import { disconnectPage } from '@/features/marketing/meta-lead-ads/services/connection-service'
import { listReceipts, recoverReceipt } from '@/features/marketing/meta-lead-ads/services/receipt-service'

const companyId = new Types.ObjectId()
const role = (escopos: string[] = []) => ({ ...toRoleLike({ id: 'r', slug: 'r', nome: 'r', posicao: 0, permissoes: ['*'] }), escopos })
const ctx = { companyId: String(companyId), auth: { userId: String(new Types.ObjectId()), authId: 'a', roles: [role()] }, can: () => true, scopedFilter: () => ({ companyId }), scope: async () => ({ allowed: true, dimensions: {} }) } as unknown as CompanyContext
const questions = [['full_name', 'FULL_NAME', 'nome'], ['phone', 'PHONE', 'celular'], ['cpf', 'CPF', 'documento'], ['email', 'EMAIL', 'email']]
const TEXT = 'Autorizo o uso publicitário'

const structure = (texto = TEXT) => ({ formId: '20', nome: 'Pedido', situacaoMeta: 'ACTIVE', perguntas: questions.map(([chave, tipo]) => ({ chave, tipo, rotulo: chave, opcoes: [] })), avisos: [{ chave: 'c1', texto, premarcada: false }] })
const submission = (answers: Record<string, string>, extra: object = {}) => ({
  ok: true,
  data: { formId: '20', criadaEm: null, respostas: Object.entries(answers).map(([pergunta, valor]) => ({ pergunta, valores: [valor] })), autorizacoes: [], plataforma: 'ig', organica: false, campanha: { id: 'c1', nome: 'Verão' }, conjunto: null, anuncio: null, ...extra },
})
const ANA = { full_name: 'Ana Souza', phone: '41999990000' }
const checked = { autorizacoes: [{ aviso: 'c1', marcada: true }] }

async function seedForm(config: object = {}, company = companyId) {
  await MarketingMetaPage.create({ companyId: company, pageId: '10', nome: 'Loja', accessToken: encryptSecret('tok'), estado: 'operacional', conectadaPor: 'u' })
  await MarketingMetaForm.create({
    companyId: company, pageId: '10', formId: '20', nome: 'Pedido', sincronizadoEm: new Date(), ativo: true, ativadoEm: new Date(Date.now() - 3_600_000),
    perguntas: questions.map(([chave, tipo]) => ({ chave, tipo, rotulo: chave, opcoes: [] })), avisos: [{ chave: 'c1', texto: TEXT, premarcada: false }],
    configuracao: { versao: 1, campos: questions.map(([pergunta, tipo, destino]) => ({ pergunta, tipo, destino })), autorizacoes: [{ aviso: 'c1', texto: TEXT, finalidade: 'atribuicao', textoVersao: 1 }], coluna: 'prospeccao', filialId: null, distribuicao: 'sem_responsavel', alternativa: null, vendedorId: null, rodizio: [], ...config },
  })
}
const notify = (id: string, seconds = Math.floor(Date.now() / 1000)) => storeSubmission({ leadgen_id: id, page_id: '10', form_id: '20', created_time: seconds })
const receiptOf = async () => (await MarketingMetaReceipt.findOne({ companyId }).sort({ _id: -1 }).lean())!
async function seedClient(extra: object = {}, celular = '5541999990000') {
  const _id = new Types.ObjectId()
  await Client.collection.insertOne({ _id, companyId, tipoPessoa: 'pf', documento: null, razaoSocial: 'Ana Souza', email: 'ana@x.co', cidade: 'Curitiba', uf: 'PR', vendedorId: null, filialId: null, ativo: true, ...extra } as never)
  await Contact.collection.insertOne({ companyId, clientId: _id, nome: 'Ana', celular, arquivadoEm: null } as never)
  return _id
}
async function deliver(id: string) {
  await notify(id)
  const { _id } = await receiptOf()
  await processReceiptById(_id, new Date())
  return (await MarketingMetaReceipt.findById(_id).lean())!
}

/** Vínculo que para depois de o contato passar ao cliente: a gravação do lead ou a da conversa falha. */
async function stopLink(ponto: string) {
  const seeded = await seedLink()
  const spy = failOnce(ponto === 'lead' ? Lead : Conversation, ponto === 'lead' ? 'findOneAndUpdate' : 'updateOne')
  const stopped = await deliver('1')
  spy.mockRestore()
  return { ...seeded, stopped }
}

/** Contato com conversa e sem cliente, e um envio com os dados do cadastro completo. */
async function seedLink() {
  await seedForm()
  const contact = new Types.ObjectId()
  const conversation = new Types.ObjectId()
  await Contact.collection.insertOne({ _id: contact, companyId, clientId: null, nome: 'Ana', celular: '5541999990000', arquivadoEm: null } as never)
  await Conversation.collection.insertOne({ _id: conversation, companyId, contactId: contact, clientId: null, whatsappNumberId: null, responsavelId: new Types.ObjectId(), filialId: null, naoLidas: [] } as never)
  mocks.read.mockResolvedValue(submission({ ...ANA, cpf: '529.982.247-25', email: 'ana@x.co' }))
  return { contact, conversation }
}

/** As primeiras chamadas que atendem à condição (`times`) falham; as outras seguem de verdade. `failures` conta as falhas simuladas. */
function failOnce(target: object, method: string, when: (...args: never[]) => boolean = () => true, times = 1) {
  const real = (target as Record<string, (...args: unknown[]) => unknown>)[method]
  const spy = vi.spyOn(target as never, method as never) as unknown as { mockImplementation: (run: unknown) => unknown; mockRestore: () => void }
  let failed = 0
  spy.mockImplementation(function (this: unknown, ...args: unknown[]) {
    if (failed >= times || !when(...(args as never[]))) return real.apply(this, args)
    failed++
    throw new Error('rede')
  })
  return Object.assign(spy, { failures: () => failed })
}

/** O processamento para logo depois de gravar o vínculo, antes da carteira e dos avisos. */
const fichaFails = () => failOnce(MarketingMetaReceipt, 'updateOne', (_: unknown, update: { $set?: object }) => Boolean(update.$set && 'fichaPendente' in update.$set && !('estado' in update.$set)))

/** Recebimento com a ficha pronta e sem dados da Meta: só falta concluir o vínculo, já vencido. */
async function stopReady() {
  const spy = failOnce(Client, 'updateOne', (_: unknown, update: { $set?: object }) => Boolean(update?.$set && 'vendedorId' in update.$set))
  const { _id } = await deliver('1')
  spy.mockRestore()
  const stopped = (await MarketingMetaReceipt.findByIdAndUpdate(_id, { $set: { proximaEm: new Date(1) } }, { returnDocument: 'after' }).lean())!
  expect([stopped.leadgenId, Boolean(stopped.vinculoContatoId)]).toEqual([null, true])
  return stopped
}

const cloneReceipts = (receipt: object, total: number) => MarketingMetaReceipt.collection.insertMany(Array.from({ length: total }, (_, i) => ({ ...receipt, _id: new Types.ObjectId(), chave: `copia-${i}` })) as never)

/** A reserva do recebimento demora: o relógio (falso) avança antes de ela voltar. */
function slowReserve(ms: number, when: (filter: { leadId?: unknown; vinculoContatoId?: unknown }) => boolean = () => true) {
  const real = MarketingMetaReceipt.findOneAndUpdate.bind(MarketingMetaReceipt) as (...args: unknown[]) => { lean: () => Promise<unknown> }
  const spy = vi.spyOn(MarketingMetaReceipt as never, 'findOneAndUpdate' as never) as unknown as { mockImplementation: (run: unknown) => unknown; mockRestore: () => void }
  spy.mockImplementation((...args: unknown[]) => {
    const query = real(...args)
    if (!when(args[0] as never)) return query
    return { lean: async () => {
      const found = await query.lean()
      if (found) vi.setSystemTime(Date.now() + ms)
      return found
    } }
  })
  return spy
}

/** O que a equipe vê do vínculo: a pílula da conversa, o evento do lead e o aviso da conversa já com o cliente. */
async function linkTrace(conversation: Types.ObjectId, leadId: Types.ObjectId | null) {
  const { clientId } = (await Conversation.findById(conversation).lean())!
  const updated = mocks.company.mock.calls.map(([call]) => call).filter((call) => call.event === 'conversation-updated' && call.payload.conversationId === String(conversation) && clientId && call.payload.clientId === String(clientId))
  return {
    vinculada: Boolean(clientId),
    pilulas: await ConversationEvent.countDocuments({ companyId, conversationId: conversation, tipo: 'vinculada' }),
    eventos: await LeadEvent.countDocuments({ companyId, leadId, tipo: 'vinculo' }),
    avisou: updated.length > 0,
  }
}

describe.skipIf(!URI)('formulários da Meta no MongoDB real', () => {
  beforeAll(async () => {
    vi.stubEnv('INTEGRATIONS_ENCRYPTION_KEY', 'chave-de-teste')
    await mongoose.connect(URI!, { dbName: `zc96_lead_ads_${Date.now()}_${process.pid}`, autoIndex: false })
    await marketingOriginMigration.run()
    await marketingMetaLeadAdsMigration.run()
    await marketingMetaLeadAdsMigration.run()
    for (const model of [Lead, Client, Contact]) await model.createIndexes()
  })
  afterAll(async () => {
    if (mongoose.connection.readyState === 1) await mongoose.connection.dropDatabase()
    await mongoose.disconnect()
    vi.unstubAllEnvs()
  })
  beforeEach(async () => {
    for (const model of [Company, Client, Contact, Conversation, ConversationEvent, Lead, LeadEvent, MarketingConsent, MarketingEvidence, MarketingInteraction, MarketingMetaForm, MarketingMetaPage, MarketingMetaReceipt, MarketingConversion, MarketingConversionDelivery, MarketingEventVersion]) await model.collection.deleteMany({})
    await Company.collection.insertOne({ _id: companyId, slug: 'acme', nome: 'Acme', ativa: true })
    mocks.eligible.clear()
    mocks.publish.mockReset()
    mocks.company.mockReset()
    mocks.finalidades = ['atribuicao']
    mocks.read.mockReset().mockResolvedValue(submission(ANA))
    mocks.form.mockReset().mockResolvedValue({ ok: true, data: structure() })
    mocks.facts = []
    mocks.policy = FACTORY_POLICY
  })

  it('entregas repetidas e simultâneas viram um recebimento e uma oportunidade', async () => {
    await seedForm()
    expect((await Promise.all([notify('900'), notify('900'), notify('900')])).reduce((sum, value) => sum + value, 0)).toBe(1)
    const { _id } = await receiptOf()
    await Promise.all([processReceiptById(_id), processReceiptById(_id)])
    expect(await notify('900')).toBe(0)
    expect(await Lead.countDocuments({ companyId })).toBe(1)
    const saved = await receiptOf()
    expect(saved).toMatchObject({ estado: 'vinculado', criado: true, leadgenId: null, origemPendente: false })
    expect(await Contact.findById(saved.contactId).lean()).toMatchObject({ nome: 'Ana Souza', celular: '5541999990000', clientId: null })
    expect(await LeadEvent.findOne({ leadId: saved.leadId }).lean()).toMatchObject({ tipo: 'criacao', caminho: 'meta_lead_ads' })
  })

  it('reentrega depois de encerrar a oportunidade não cria outra; envio novo cria', async () => {
    await seedForm()
    const first = await deliver('1')
    await Lead.collection.updateOne({ _id: first.leadId! }, { $set: { etapa: 'perdido', emAndamento: false } })
    expect(await notify('1')).toBe(0)
    expect(await Lead.countDocuments()).toBe(1)
    expect(String((await deliver('2')).leadId)).not.toBe(String(first.leadId))
  })

  it('lead em andamento é reaproveitado sem mudar etapa nem responsável', async () => {
    const seller = String(new Types.ObjectId())
    const owner = new Types.ObjectId()
    mocks.eligible.add(seller)
    await seedForm({ distribuicao: 'fixo', vendedorId: seller })
    const first = await deliver('1')
    expect(String((await Lead.findById(first.leadId).lean())!.responsavelId)).toBe(seller)
    await Lead.collection.updateOne({ _id: first.leadId! }, { $set: { responsavelId: owner, etapa: 'negociacao' } })
    const second = await deliver('2')
    expect([String(second.leadId), second.criado]).toEqual([String(first.leadId), false])
    expect(await Lead.findById(first.leadId).lean()).toMatchObject({ etapa: 'negociacao', responsavelId: owner })
  })

  it('cada empresa que ativou o formulário recebe a sua oportunidade; formulário pausado e envio anterior à ativação não entram', async () => {
    const other = new Types.ObjectId()
    await Company.collection.insertOne({ _id: other, slug: 'beta', nome: 'Beta', ativa: true })
    await seedForm()
    await seedForm({}, other)
    expect(await notify('1')).toBe(2)
    await MarketingMetaForm.updateOne({ companyId: other }, { $set: { ativo: false } })
    expect(await notify('2')).toBe(1)
    expect(await notify('3', Math.floor(Date.now() / 1000) - 7200)).toBe(0)
  })

  it('rodízio alterna, pula quem não pode receber e não gira no reaproveitamento', async () => {
    const [a, b, c] = [1, 2, 3].map(() => String(new Types.ObjectId()))
    mocks.eligible.add(a).add(c)
    await seedForm({ distribuicao: 'rodizio', rodizio: [a, b, c] })
    const owners: string[] = []
    for (const [index, phone] of ['41999990001', '41999990002', '41999990003'].entries()) {
      mocks.read.mockResolvedValue(submission({ ...ANA, phone }))
      owners.push(String((await Lead.findById((await deliver(String(index))).leadId).lean())!.responsavelId))
    }
    expect(owners).toEqual([a, c, a])
    const before = (await MarketingMetaForm.findOne().lean())!.posicaoRodizio
    await deliver('9')
    expect((await MarketingMetaForm.findOne().lean())!.posicaoRodizio).toBe(before)
  })

  it('envios simultâneos não recebem o mesmo turno do rodízio', async () => {
    const sellers = [1, 2, 3].map(() => String(new Types.ObjectId()))
    sellers.forEach((id) => mocks.eligible.add(id))
    await seedForm({ distribuicao: 'rodizio', rodizio: sellers })
    let phone = 0
    mocks.read.mockImplementation(async () => submission({ ...ANA, phone: `4199999100${phone++}` }))
    await Promise.all(['1', '2', '3'].map((id) => notify(id)))
    const receipts = await MarketingMetaReceipt.find().lean()
    await Promise.all(receipts.map((item) => processReceiptById(item._id)))
    for (const item of await MarketingMetaReceipt.find({ estado: 'retentativa' }).lean()) await processReceiptById(item._id, new Date(Date.now() + 3_600_000))
    expect((await Lead.find().lean()).map((lead) => String(lead.responsavelId)).sort()).toEqual([...sellers].sort())
  })

  it('opt-out não cria nada e apaga o id; identidade insuficiente ou divergente espera correção', async () => {
    await seedForm()
    await Contact.collection.insertOne({ companyId, clientId: null, nome: 'Ana', celular: '5541999990000', arquivadoEm: null, optOutEm: new Date() })
    expect(await deliver('1')).toMatchObject({ estado: 'opt_out', leadgenId: null })
    mocks.read.mockResolvedValue(submission({ full_name: 'Bia', email: 'ana@x.co' }))
    expect(await deliver('2')).toMatchObject({ estado: 'identificacao', motivo: 'identificacao_insuficiente' })
    expect(await Lead.countDocuments()).toBe(0)
  })

  it('cliente existente só tem os campos vazios completados', async () => {
    await seedForm()
    const client = new Types.ObjectId()
    await Client.collection.insertOne({ _id: client, companyId, tipoPessoa: 'pf', documento: '52998224725', razaoSocial: 'Ana de Souza', email: 'antigo@x.co', cidade: 'Curitiba', uf: 'PR', vendedorId: null, filialId: null, ativo: true })
    await Contact.collection.insertOne({ companyId, clientId: client, nome: 'Ana', celular: '5541999990000', arquivadoEm: null })
    mocks.read.mockResolvedValue(submission({ ...ANA, email: 'novo@x.co' }))
    const saved = await deliver('1')
    expect(saved).toMatchObject({ estado: 'vinculado', clientId: client })
    expect((await Client.findById(client).lean())!.email).toBe('antigo@x.co')
    await Client.collection.updateOne({ _id: client }, { $set: { email: null } })
    await deliver('2')
    expect((await Client.findById(client).lean())!.email).toBe('novo@x.co')
    expect([await Lead.countDocuments(), await Contact.countDocuments()]).toEqual([1, 1])
  })

  it('documento novo cadastra o cliente; com a ficha incompleta, entra como contato com o dado pendente', async () => {
    await seedForm()
    mocks.read.mockResolvedValue(submission({ ...ANA, phone: '41999990002', cpf: '11.222.333/0001-81' }))
    expect(await deliver('1')).toMatchObject({ estado: 'vinculado', clientId: null, camposPendentes: ['CPF ou CNPJ'], leadgenId: expect.anything() })
    expect(await Client.countDocuments()).toBe(0)
    mocks.read.mockResolvedValue(submission({ ...ANA, cpf: '529.982.247-25' }))
    const saved = await deliver('2')
    expect(await Client.findOne().lean()).toMatchObject({ _id: saved.clientId, documento: '52998224725', razaoSocial: 'Ana Souza' })
    expect(await Contact.findById(saved.contactId).lean()).toMatchObject({ clientId: saved.clientId, celular: '5541999990000' })
  })

  it('celular de um cliente com o documento de outro não associa ninguém', async () => {
    await seedForm()
    const [one, two] = [new Types.ObjectId(), new Types.ObjectId()]
    await Client.collection.insertMany([{ _id: one, companyId, documento: '52998224725', razaoSocial: 'Um' }, { _id: two, companyId, documento: '11144477735', razaoSocial: 'Dois' }])
    await Contact.collection.insertOne({ companyId, clientId: one, nome: 'Ana', celular: '5541999990000', arquivadoEm: null })
    mocks.read.mockResolvedValue(submission({ ...ANA, cpf: '111.444.777-35' }))
    expect(await deliver('1')).toMatchObject({ estado: 'identificacao', motivo: 'identidade_ambigua' })
    expect(await Lead.countDocuments()).toBe(0)
  })

  it('recebimento cancelado no meio do processamento não deixa oportunidade para trás', async () => {
    await seedForm()
    mocks.read.mockImplementation(async () => {
      await MarketingMetaReceipt.updateMany({}, { $set: { estado: 'cancelado', token: null, proximaEm: null, leadgenId: null } })
      return submission(ANA)
    })
    expect(await deliver('1')).toMatchObject({ estado: 'cancelado', leadId: null })
    expect([await Lead.countDocuments(), await LeadEvent.countDocuments(), await Contact.countDocuments(), await Client.countDocuments()]).toEqual([0, 0, 0, 0])

    const client = await seedClient({ email: null })
    mocks.read.mockImplementation(async () => {
      await MarketingMetaReceipt.updateMany({}, { $set: { estado: 'cancelado', token: null, proximaEm: null, leadgenId: null } })
      return submission({ ...ANA, email: 'novo@x.co' })
    })
    expect(await deliver('2')).toMatchObject({ estado: 'cancelado', leadId: null })
    expect([(await Client.findById(client).lean())!.email, await Client.countDocuments(), await Contact.countDocuments()]).toEqual([null, 1, 1])
  })

  it('perder o vendedor e a página durante o processamento não deixa contato nem ficha alterada', async () => {
    const seller = String(new Types.ObjectId())
    await seedForm({ distribuicao: 'fixo', vendedorId: seller })
    const client = await seedClient({ email: null })
    mocks.read.mockResolvedValue(submission({ ...ANA, email: 'novo@x.co' }))
    // Elegível na primeira conferência; na seguinte já perdeu o acesso e a página foi desconectada.
    const has = vi.spyOn(mocks.eligible, 'has').mockReturnValueOnce(true).mockReturnValue(false)
    const create = vi.spyOn(Lead.prototype, 'save').mockImplementationOnce(async () => {
      await disconnectPage(ctx, String((await MarketingMetaPage.findOne().lean())!._id))
      throw Object.assign(new Error('disputa'), { code: 11000 })
    })
    const saved = await deliver('1')
    has.mockRestore()
    create.mockRestore()
    expect(saved).toMatchObject({ estado: 'cancelado', leadId: null })
    expect((await Client.findById(client).lean())!.email).toBeNull()
    expect([await Lead.countDocuments(), await Contact.countDocuments()]).toEqual([0, 1])
  })

  it('desconectar enquanto a oportunidade é gravada desfaz o contato novo junto', async () => {
    await seedForm()
    const save = Contact.prototype.save
    const spy = vi.spyOn(Contact.prototype, 'save').mockImplementationOnce(async function (this: InstanceType<typeof Contact>, ...args: unknown[]) {
      const result = await save.apply(this, args as never)
      await disconnectPage(ctx, String((await MarketingMetaPage.findOne().lean())!._id))
      return result
    } as never)
    const saved = await deliver('1')
    spy.mockRestore()
    expect(saved).toMatchObject({ estado: 'cancelado', leadId: null })
    expect([await Lead.countDocuments(), await LeadEvent.countDocuments(), await Contact.countDocuments()]).toEqual([0, 0, 0])
  })

  it('prazo reduzido durante a consulta impede gravar a pessoa, a ficha e a origem', async () => {
    await seedForm()
    const client = await seedClient({ email: null })
    const prazos = { ...FACTORY_POLICY.prazos, retencaoEvidencias: 1 }
    const shorten = async () => {
      await MarketingMetaReceipt.updateMany({}, { $set: { recebidaEm: new Date(Date.now() - 2 * 86_400_000) } })
      mocks.policy = { versao: 1, prazos, revisoes: [{ versao: 1, prazos, em: new Date() }] }
    }
    const answers = submission({ ...ANA, email: 'novo@x.co' }, checked)
    mocks.read.mockImplementationOnce(async () => (await shorten(), answers))
    expect((await deliver('1')).leadId).toBeNull()
    expect([await Lead.countDocuments(), (await Client.findById(client).lean())!.email]).toEqual([0, null])

    // Oportunidade já criada, com a ficha completa e só a origem pendente.
    mocks.policy = FACTORY_POLICY
    mocks.read.mockResolvedValue(submission(ANA, checked))
    mocks.form.mockResolvedValueOnce({ ok: false, falha: 'temporaria' })
    const waiting = await deliver('2')
    expect(waiting).toMatchObject({ origemPendente: true, fichaPendente: [] })
    mocks.read.mockImplementationOnce(async () => (await shorten(), submission(ANA, checked)))
    await processReceiptById(waiting._id, waiting.proximaEm!)
    expect([await MarketingConsent.countDocuments(), await MarketingInteraction.countDocuments(), await MarketingEvidence.countDocuments()]).toEqual([0, 0, 0])
  })

  describe('prazo que acaba entre a reserva renovada e a gravação da ficha', () => {
    /** Envio de dois dias, com a oportunidade ainda por criar e o prazo de sete dias valendo. */
    async function processOld(answers: Record<string, string>) {
      mocks.read.mockResolvedValueOnce({ ok: false, falha: 'temporaria' })
      const { _id } = await deliver('1')
      await MarketingMetaReceipt.updateOne({ _id }, { $set: { recebidaEm: new Date(Date.now() - 2 * 86_400_000), proximaEm: new Date(0) } })
      mocks.read.mockResolvedValue(submission(answers))
      await processReceiptById(_id)
      return (await MarketingMetaReceipt.findById(_id).lean())!
    }
    /** No instante da gravação, a política cai para um dia; `limpar`: a rotina ainda apaga os dados de recuperação. */
    function shortenAt(target: object, method: string, limpar: boolean) {
      const real = (target as Record<string, (...args: unknown[]) => unknown>)[method]
      const spy = vi.spyOn(target as never, method as never) as unknown as { mockImplementationOnce: (run: unknown) => unknown; mockRestore: () => void }
      spy.mockImplementationOnce(async function (this: unknown, ...args: unknown[]) {
        const prazos = { ...FACTORY_POLICY.prazos, retencaoEvidencias: 1 }
        mocks.policy = { versao: 1, prazos, revisoes: [{ versao: 1, prazos, em: new Date() }] }
        if (limpar) await expireReceipts()
        return real.apply(this, args)
      })
      return spy
    }

    it.each([true, false])('campo do cliente (com a limpeza feita: %s)', async (limpar) => {
      await seedForm()
      const client = await seedClient({ email: null })
      const spy = shortenAt(Client, 'updateOne', limpar)
      const saved = await processOld({ ...ANA, email: 'novo@x.co' })
      spy.mockRestore()
      expect((await Client.findById(client).lean())!.email).toBeNull()
      expect(saved).toMatchObject({ estado: 'vinculado', camposPendentes: ['nome', 'celular', 'email'].map(() => expect.any(String)) })
    })

    it('cliente novo do contato', async () => {
      await seedForm()
      const spy = shortenAt(Client.prototype, 'save', true)
      const { contactId } = await processOld({ ...ANA, cpf: '529.982.247-25' })
      spy.mockRestore()
      expect([await Client.countDocuments(), (await Contact.findById(contactId).lean())!.clientId]).toEqual([0, null])
    })

    it('contato novo do cliente', async () => {
      await seedForm()
      await seedClient({ documento: '52998224725' }, '5541988887777')
      const spy = shortenAt(Contact.prototype, 'save', true)
      await processOld({ ...ANA, cpf: '529.982.247-25' })
      spy.mockRestore()
      expect(await Contact.countDocuments()).toBe(1)
    })

    it.each([true, false])('telefone fixo do contato (com cliente: %s)', async (comCliente) => {
      await seedForm()
      await MarketingMetaForm.updateOne({}, { $set: { 'configuracao.campos.3.destino': 'telefone' } })
      if (comCliente) await seedClient()
      else await Contact.collection.insertOne({ companyId, clientId: null, nome: 'Ana', celular: '5541999990000', telefone: null, arquivadoEm: null } as never)
      const spy = shortenAt(Contact, 'updateOne', true)
      await processOld({ ...ANA, email: '4133334444' })
      spy.mockRestore()
      expect((await Contact.findOne().lean())!.telefone ?? null).toBeNull()
    })

    it.each([
      ['lead', 'antes da gravação', true],
      ['conversa', 'antes da gravação', true],
      ['conversa', 'antes da gravação', false],
      ['conversa', 'durante a gravação', true],
      ['conversa', 'na mescla com o lead do cliente', true],
    ])('vínculo retomado (parou em: %s; %s; com a limpeza feita: %s)', async (ponto, momento, limpar) => {
      const { conversation, stopped } = await stopLink(ponto)
      if (momento.startsWith('na mescla')) {
        const { clientId } = (await Contact.findOne().lean())!
        await Lead.collection.insertOne({ companyId, clientId, contactId: null, etapa: 'prospeccao', emAndamento: true } as never)
      }
      const before = (await Conversation.findById(conversation).lean())!
      await MarketingMetaReceipt.updateOne({ _id: stopped._id }, { $set: { recebidaEm: new Date(Date.now() - 2 * 86_400_000), proximaEm: new Date(0) } })
      const spy = momento !== 'antes da gravação' ? shortenAt(Conversation, 'updateOne', limpar) : shortenAt(Contact, 'exists', limpar)
      await processReceiptById(stopped._id)
      spy.mockRestore()
      expect(mocks.policy).not.toBe(FACTORY_POLICY)
      expect((await Lead.findById(stopped.leadId).lean())!.clientId).toBeNull()
      expect(await Conversation.findById(conversation).lean()).toEqual(before)
      // Os eventos são desfeitos junto: nenhum registro de um vínculo que não aconteceu.
      expect([await ConversationEvent.countDocuments({ tipo: 'vinculada' }), await LeadEvent.countDocuments({ tipo: { $in: ['vinculo', 'mescla'] } })]).toEqual([0, 0])
    })
  })

  it.each(['primeira tentativa', 'retomada'])('falha ao gravar o evento do funil (na %s): nada fica pela metade e a tentativa seguinte deixa histórico e aviso', async (momento) => {
    const eventFails = () => failOnce(LeadEvent, 'create', (input: unknown) => [input].flat().some((item) => (item as { tipo: string }).tipo === 'vinculo'))
    const { conversation, stopped } = await (async () => {
      if (momento === 'retomada') {
        const first = await stopLink('lead')
        const spy = eventFails()
        await processReceiptById(first.stopped._id, first.stopped.proximaEm!)
        spy.mockRestore()
        return { ...first, stopped: (await MarketingMetaReceipt.findById(first.stopped._id).lean())! }
      }
      const seeded = await seedLink()
      const spy = eventFails()
      const stopped = await deliver('1')
      spy.mockRestore()
      return { ...seeded, stopped }
    })()
    expect((await Lead.findById(stopped.leadId).lean())!.clientId).toBeNull()
    expect(await linkTrace(conversation, stopped.leadId)).toEqual({ vinculada: false, pilulas: 0, eventos: 0, avisou: false })

    await processReceiptById(stopped._id, stopped.proximaEm!)
    expect(await linkTrace(conversation, stopped.leadId)).toEqual({ vinculada: true, pilulas: 1, eventos: 1, avisou: true })
    expect(await receiptOf()).toMatchObject({ vinculoContatoId: null, proximaEm: null, leadgenId: null, camposPendentes: [] })
  })

  it.each([
    ['primeira tentativa', 'nada'],
    ['retomada', 'nada'],
    ['retomada', 'página fora do ar'],
    ['retomada', 'prazo encerrado'],
    ['retomada', 'dados eliminados'],
  ])('falha depois de gravar o vínculo (na %s; em seguida: %s): a carteira e os avisos são concluídos, sem repetir o histórico', async (momento, depois) => {
    const carteiraFails = () => failOnce(Client, 'updateOne', (_: unknown, update: { $set?: object }) => Boolean(update?.$set && 'vendedorId' in update.$set))
    const start = momento === 'retomada' ? await stopLink('lead') : null
    const seeded = start ?? (await seedLink())
    // Com a ficha pronta, só a carteira falta; nos outros casos o recebimento para antes, ainda à espera da Meta.
    const spy = depois === 'nada' ? carteiraFails() : fichaFails()
    if (start) await processReceiptById(start.stopped._id, start.stopped.proximaEm!)
    else await deliver('1')
    spy.mockRestore()
    const failed = await receiptOf()
    expect(failed.vinculoContatoId).toEqual(seeded.contact)
    expect(failed.proximaEm).not.toBeNull()
    expect(Boolean(failed.leadgenId)).toBe(depois !== 'nada')
    expect(await linkTrace(seeded.conversation, failed.leadId)).toEqual({ vinculada: true, pilulas: 1, eventos: 1, avisou: false })

    if (depois === 'página fora do ar') await MarketingMetaPage.updateOne({ companyId }, { $set: { estado: 'reconectar' } })
    if (depois === 'prazo encerrado') await expireReceipts(new Date(failed.expiraEm.getTime() + 1))
    if (depois === 'dados eliminados') await eraseContactMarketing(ctx, String(seeded.contact))
    const later = new Date((depois === 'prazo encerrado' ? failed.expiraEm.getTime() : Date.now()) + 86_400_000)
    await processReceiptById(failed._id, later)
    expect(await linkTrace(seeded.conversation, failed.leadId)).toEqual({ vinculada: true, pilulas: 1, eventos: 1, avisou: true })
    expect((await Client.findOne().lean())!.vendedorId).toEqual((await Conversation.findById(seeded.conversation).lean())!.responsavelId)
    const settled = await receiptOf()
    expect(settled.vinculoContatoId).toBeNull()
    // Só a página fora do ar ainda espera pela Meta; nos outros casos o recebimento sai da fila.
    expect([Boolean(settled.leadgenId), Boolean(settled.proximaEm)]).toEqual(depois === 'página fora do ar' ? [true, true] : [false, false])
  })

  it('vínculo por concluir que vence durante o lote é concluído pela fila, e não só apagado', async () => {
    const { contact, conversation } = await seedLink()
    const spy = fichaFails()
    const stopped = await deliver('1')
    spy.mockRestore()
    expect(stopped.vinculoContatoId).toEqual(contact)
    await notify('2')
    const other = await receiptOf()
    // O outro recebimento espera a Meta; o vínculo ainda não venceu no começo do lote e vence nessa espera.
    await MarketingMetaReceipt.updateOne({ _id: other._id }, { $set: { proximaEm: new Date(0) } })
    await MarketingMetaReceipt.updateOne({ _id: stopped._id }, { $set: { proximaEm: new Date(Date.now() + 400) } })
    mocks.read.mockImplementationOnce(async () => {
      await new Promise((resolve) => setTimeout(resolve, 600))
      return submission({ full_name: 'Bia', phone: '41988887777' })
    })
    expect(await runLeadAdsQueue()).toBe(2)
    expect(await linkTrace(conversation, stopped.leadId)).toEqual({ vinculada: true, pilulas: 1, eventos: 1, avisou: true })
    expect((await Client.findOne().lean())!.vendedorId).toEqual((await Conversation.findById(conversation).lean())!.responsavelId)
    expect(await MarketingMetaReceipt.findById(stopped._id).lean()).toMatchObject({ vinculoContatoId: null, proximaEm: null, leadgenId: null })
  })

  it.each(['ficha pronta', 'à espera da Meta'])('Meta lenta e formulários novos ocupando todo o tempo da fila não deixam o vínculo sem vez (%s)', async (momento) => {
    const { conversation } = await seedLink()
    const spy = momento === 'ficha pronta' ? failOnce(Client, 'updateOne', (_: unknown, update: { $set?: object }) => Boolean(update?.$set && 'vendedorId' in update.$set)) : fichaFails()
    const stopped = await deliver('1')
    spy.mockRestore()
    expect(stopped.vinculoContatoId).not.toBeNull()
    expect(Boolean(stopped.leadgenId)).toBe(momento !== 'ficha pronta')
    for (const id of ['2', '3', '4']) await notify(id)
    await MarketingMetaReceipt.updateMany({ _id: { $ne: stopped._id } }, { $set: { proximaEm: new Date(0) } })
    await MarketingMetaReceipt.updateOne({ _id: stopped._id }, { $set: { proximaEm: new Date(1) } })
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() })
    try {
      // Cada consulta gasta, sozinha, o tempo todo de uma execução.
      mocks.read.mockImplementation(async () => {
        vi.setSystemTime(Date.now() + LEAD_ADS.orcamentoMs + 1000)
        return submission({ full_name: 'Bia', phone: '41988887777' })
      })
      // À espera da Meta: um novo, a retomada (que termina fora do prazo) e, na seguinte, o vínculo dela.
      for (let i = 0; i < (momento === 'ficha pronta' ? 2 : 3); i++) expect(await runLeadAdsQueue()).toBe(1)
    } finally {
      vi.useRealTimers()
    }
    expect(await MarketingMetaReceipt.countDocuments({ leadId: null })).toBeGreaterThan(0)
    expect((await MarketingMetaReceipt.findById(stopped._id).lean())!.vinculoContatoId).toBeNull()
    expect((await Client.findOne().lean())!.vendedorId).toEqual((await Conversation.findById(conversation).lean())!.responsavelId)
  })

  it('fila só de vínculos: cada execução respeita o limite', async () => {
    await seedLink()
    const { _id, ...stopped } = await stopReady()
    await cloneReceipts(stopped, LEAD_ADS.lote + 9)
    const left = () => MarketingMetaReceipt.countDocuments({ vinculoContatoId: { $ne: null } })
    expect(await runLeadAdsQueue()).toBe(0)
    expect(await left()).toBe(10)
    await runLeadAdsQueue()
    expect(await left()).toBe(0)
    expect((await MarketingMetaReceipt.findById(_id).lean())!.proximaEm).toBeNull()
  })

  it('vínculo lento não deixa começar uma consulta fora do prazo, nem deixa o formulário novo sem vez', async () => {
    await seedLink()
    const stopped = await stopReady()
    // Dois de cada: sobra trabalho dos dois lados, seja de quem for a vez.
    await cloneReceipts(stopped, 1)
    for (const id of ['2', '3']) await notify(id)
    mocks.read.mockClear()
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 1000 })
    const slow = () => vi.setSystemTime(Date.now() + LEAD_ADS.orcamentoMs + 1000)
    const units = async () => [await MarketingMetaReceipt.countDocuments({ leadId: stopped.leadId, vinculoContatoId: null }), mocks.read.mock.calls.length]
    try {
      mocks.company.mockImplementation(async (call: { event: string }) => (call.event === 'conversation-updated' ? void slow() : undefined))
      mocks.read.mockImplementation(async () => {
        slow()
        return submission({ full_name: 'Bia', phone: '41988887777' })
      })
      await runLeadAdsQueue()
      const [links, reads] = await units()
      expect(links + reads).toBe(1)
      await runLeadAdsQueue()
      expect(await units()).toEqual([1, 1])
    } finally {
      vi.useRealTimers()
    }
  })

  it.each(['formulário novo', 'retomada', 'vínculo'])('o tempo acaba durante a reserva (%s): nada começa, e o item volta à fila como estava', async (momento) => {
    await seedLink()
    if (momento === 'formulário novo') await notify('1')
    if (momento === 'retomada') {
      const spy = fichaFails()
      await deliver('1')
      spy.mockRestore()
    }
    if (momento === 'vínculo') await stopReady()
    await MarketingMetaReceipt.updateMany({}, { $set: { proximaEm: new Date(1) } })
    const before = await receiptOf()
    mocks.read.mockClear()
    mocks.company.mockClear()
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 1000 })
    const spy = slowReserve(LEAD_ADS.orcamentoMs + 1000)
    try {
      expect(await runLeadAdsQueue()).toBe(0)
      spy.mockRestore()
      expect(mocks.read).not.toHaveBeenCalled()
      expect(mocks.company).not.toHaveBeenCalled()
      const { estado, motivo, tentativas, proximaEm, token, vinculoContatoId } = before
      expect(await receiptOf()).toMatchObject({ estado, motivo, tentativas, proximaEm, token, vinculoContatoId })
      await runLeadAdsQueue()
    } finally {
      spy.mockRestore()
      vi.useRealTimers()
    }
    expect(mocks.read).toHaveBeenCalledTimes(momento === 'vínculo' ? 0 : 1)
    expect(await receiptOf()).toMatchObject({ estado: 'vinculado', leadgenId: null, vinculoContatoId: null, proximaEm: null })
  })

  it('formulário devolvido por falta de tempo é o primeiro da execução seguinte, mesmo com vínculos lentos em toda execução', async () => {
    await seedLink()
    await cloneReceipts(await stopReady(), 9)
    for (const id of ['2', '3']) await notify(id)
    mocks.read.mockClear()
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 1000 })
    let linkMs = LEAD_ADS.orcamentoMs + 1000
    mocks.company.mockImplementation(async (call: { event: string }) => (call.event === 'conversation-updated' ? void vi.setSystemTime(Date.now() + linkMs) : undefined))
    mocks.read.mockImplementation(async () => {
      vi.setSystemTime(Date.now() + LEAD_ADS.orcamentoMs + 1000)
      return submission({ full_name: 'Bia', phone: '41988887777' })
    })
    let spy: { mockRestore: () => void } | null = null
    try {
      // Até o primeiro formulário passar: daqui, a próxima vez é a do vínculo.
      for (let i = 0; i < 2 && mocks.read.mock.calls.length === 0; i++) await runLeadAdsQueue()
      expect(mocks.read).toHaveBeenCalledTimes(1)
      linkMs = LEAD_ADS.orcamentoMs - 1000
      spy = slowReserve(2000, (filter) => filter.leadId === null)
      await runLeadAdsQueue()
      expect(mocks.read).toHaveBeenCalledTimes(1)
      await runLeadAdsQueue()
      expect(mocks.read).toHaveBeenCalledTimes(2)
    } finally {
      spy?.mockRestore()
      vi.useRealTimers()
    }
  })

  it('erro inesperado na consulta não impede o vínculo de ser concluído', async () => {
    await seedLink()
    const fails = fichaFails()
    const stopped = await deliver('1')
    fails.mockRestore()
    mocks.read.mockRejectedValueOnce(new Error('rede'))
    await processReceiptById(stopped._id, stopped.proximaEm!)
    expect(await receiptOf()).toMatchObject({ vinculoContatoId: null, leadgenId: expect.anything(), proximaEm: expect.any(Date) })
  })

  it.each(['retomada', 'primeira tentativa', 'Meta com falha', 'erro inesperado'])('consulta que termina depois do prazo não começa a carteira nem os avisos (%s): o vínculo segue agendado', async (momento) => {
    await seedLink()
    if (momento === 'primeira tentativa') await notify('1')
    else {
      const fails = fichaFails()
      await deliver('1')
      fails.mockRestore()
    }
    await MarketingMetaReceipt.updateMany({}, { $set: { proximaEm: new Date(1) } })
    const answer = await mocks.read()
    mocks.read.mockClear()
    mocks.company.mockClear()
    const linkNotices = () => mocks.company.mock.calls.filter(([call]) => call.event === 'conversation-updated').length
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 1000 })
    try {
      mocks.read.mockImplementationOnce(async () => {
        vi.setSystemTime(Date.now() + LEAD_ADS.orcamentoMs + 1000)
        if (momento === 'erro inesperado') throw new Error('rede')
        return momento === 'Meta com falha' ? { ok: false, falha: 'temporaria' } : answer
      })
      expect(await runLeadAdsQueue()).toBe(1)
      expect(mocks.read).toHaveBeenCalledTimes(1)
      expect(linkNotices()).toBe(0)
      expect((await Client.findOne().lean())!.vendedorId ?? null).toBeNull()
      const waiting = await receiptOf()
      expect(waiting).toMatchObject({ vinculoContatoId: expect.anything(), token: null, proximaEm: expect.any(Date) })
      const semMeta = momento === 'retomada' || momento === 'primeira tentativa'
      if (semMeta) expect([waiting.leadgenId, waiting.proximaEm! <= new Date()]).toEqual([null, true])
      else {
        // O vínculo não espera a nova consulta à Meta, que segue na hora marcada.
        await runLeadAdsQueue()
        expect(mocks.read).toHaveBeenCalledTimes(1)
        const { estado, tentativas, proximaEm } = waiting
        expect(await receiptOf()).toMatchObject({ vinculoContatoId: null, leadgenId: expect.anything(), estado, tentativas, proximaEm })
        vi.setSystemTime(waiting.proximaEm!.getTime() + 1)
      }
      await runLeadAdsQueue()
      expect(mocks.read).toHaveBeenCalledTimes(semMeta ? 1 : 2)
    } finally {
      vi.useRealTimers()
    }
    expect(linkNotices()).toBeGreaterThan(0)
    expect((await Client.findOne().lean())!.vendedorId).toBeTruthy()
    expect(await receiptOf()).toMatchObject({ leadgenId: null, vinculoContatoId: null, proximaEm: null })
  })

  it.each([
    ['faltou tempo', 'conclui o vínculo'],
    ['carteira falhou', 'conclui o vínculo'],
    ['carteira falhou', 'pede a recuperação antes'],
  ])('ficha à espera de correção com o vínculo adiado (%s; em seguida: %s): a Meta só é consultada de novo a pedido', async (motivo, depois) => {
    const { conversation } = await seedLink()
    const fails = fichaFails()
    await deliver('1')
    fails.mockRestore()
    const answer = (email: string) => submission({ ...ANA, cpf: '529.982.247-25', email })
    await MarketingMetaReceipt.updateMany({}, { $set: { proximaEm: new Date(1) } })
    mocks.read.mockReset()
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 1000 })
    const carteira = motivo === 'carteira falhou' ? failOnce(Client, 'updateOne', (_: unknown, update: { $set?: object }) => Boolean(update?.$set && 'vendedorId' in update.$set), 2) : null
    try {
      mocks.read.mockImplementation(async () => {
        if (motivo === 'faltou tempo') vi.setSystemTime(Date.now() + LEAD_ADS.orcamentoMs + 1000)
        return answer('sem arroba')
      })
      await runLeadAdsQueue()
      if (carteira) expect(carteira.failures()).toBe(2)
      carteira?.mockRestore()
      const waiting = await receiptOf()
      expect(waiting).toMatchObject({ camposPendentes: ['E-mail'], leadgenId: expect.anything(), vinculoContatoId: expect.anything(), soVinculo: true, proximaEm: expect.any(Date) })
      expect(mocks.read).toHaveBeenCalledTimes(1)
      vi.setSystemTime(Math.max(Date.now(), waiting.proximaEm!.getTime()) + 1000)
      if (depois === 'conclui o vínculo') {
        // Pelo id, a consulta à Meta é tentada antes do vínculo: a marca é o que a impede.
        if (motivo === 'carteira falhou') await processReceiptById(waiting._id)
        for (let i = 0; i < 3; i++) await runLeadAdsQueue()
        expect(mocks.read).toHaveBeenCalledTimes(1)
        expect(await receiptOf()).toMatchObject({ camposPendentes: ['E-mail'], leadgenId: expect.anything(), vinculoContatoId: null, soVinculo: false, proximaEm: null, token: null })
        expect((await Client.findOne().lean())!.vendedorId).toEqual((await Conversation.findById(conversation).lean())!.responsavelId)
      }
      mocks.read.mockImplementation(async () => answer('ana@x.co'))
      await recoverReceipt(ctx, String(waiting._id))
      await runLeadAdsQueue()
      expect(mocks.read).toHaveBeenCalledTimes(2)
    } finally {
      carteira?.mockRestore()
      vi.useRealTimers()
    }
    expect(await receiptOf()).toMatchObject({ camposPendentes: [], leadgenId: null, vinculoContatoId: null, proximaEm: null })
    expect((await Client.findOne().lean())!.email).toBe('ana@x.co')
  })

  it.each(['ficha à espera de correção', 'ficha pronta'])('processo que cai logo depois de concluir o vínculo não prende o recebimento (%s)', async (ficha) => {
    const aguarda = ficha === 'ficha à espera de correção'
    await seedLink()
    const fails = fichaFails()
    const { _id } = await deliver('1')
    fails.mockRestore()
    const answer = (email: string) => submission({ ...ANA, cpf: '529.982.247-25', email })
    mocks.read.mockReset().mockResolvedValue(answer(aguarda ? 'sem arroba' : 'ana@x.co'))
    const carteira = failOnce(Client, 'updateOne', (_: unknown, update: { $set?: object }) => Boolean(update?.$set && 'vendedorId' in update.$set), 2)
    await processReceiptById(_id, new Date(Date.now() + 86_400_000))
    // As duas chances do vínculo nesta vez: antes e depois da ficha.
    expect(carteira.failures()).toBe(2)
    carteira.mockRestore()
    expect(await receiptOf()).toMatchObject({ vinculoContatoId: expect.anything(), soVinculo: aguarda, token: null })
    expect(mocks.read).toHaveBeenCalledTimes(1)

    // Depois da gravação que tira a marca do vínculo, nada mais deste processo chega ao banco.
    const real = MarketingMetaReceipt.updateOne
    let caiu = false
    const queda = vi.spyOn(MarketingMetaReceipt, 'updateOne').mockImplementation(function (this: unknown, ...args: unknown[]) {
      if (caiu) throw new Error('processo encerrado')
      const set = (args[1] as { $set?: { vinculoContatoId?: unknown } }).$set
      if (set && set.vinculoContatoId === null) caiu = true
      return (real as (...input: unknown[]) => unknown).apply(this, args)
    } as never)
    await processReceiptById(_id, new Date(Date.now() + 2 * 86_400_000)).catch(() => undefined)
    queda.mockRestore()
    expect(caiu).toBe(true)
    expect(await receiptOf()).toMatchObject({ vinculoContatoId: null, soVinculo: false, token: null, proximaEm: null })

    // A reserva já venceu e a fila roda de novo: a Meta só é consultada quando alguém pede.
    await processReceiptById(_id, new Date(Date.now() + 3 * 86_400_000))
    expect(mocks.read).toHaveBeenCalledTimes(1)
    if (!aguarda) return
    mocks.read.mockResolvedValue(answer('ana@x.co'))
    await recoverReceipt(ctx, String(_id))
    await processReceiptById(_id, new Date(Date.now() + 1000))
    expect(mocks.read).toHaveBeenCalledTimes(2)
    expect(await receiptOf()).toMatchObject({ camposPendentes: [], leadgenId: null })
    expect((await Client.findOne().lean())!.email).toBe('ana@x.co')
  })

  it('retomada devolvida por falta de tempo passa na frente do formulário que chegou depois', async () => {
    await seedLink()
    const fails = fichaFails()
    const { _id } = await deliver('1')
    fails.mockRestore()
    const agenda = (proximaEm: Date) => MarketingMetaReceipt.updateOne({ _id }, { $set: { proximaEm } })
    await agenda(new Date(Date.now() + 3_600_000))
    // Execuções vazias até a preferência ser dos novos, que é quando a retomada é reservada pelo lado alternativo.
    const spy = vi.spyOn(MarketingMetaReceipt, 'findOneAndUpdate')
    let first: unknown = null
    for (let i = 0; i < 2 && first === null; i++) {
      spy.mockClear()
      await runLeadAdsQueue()
      first = spy.mock.calls.map(([filter]) => filter as { leadId?: unknown }).find((filter) => 'leadId' in filter)!.leadId
    }
    spy.mockRestore()
    expect(first).toEqual({ $ne: null })
    await agenda(new Date(1))
    const answer = await mocks.read()
    mocks.read.mockClear()
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 1000 })
    const slow = slowReserve(LEAD_ADS.orcamentoMs + 1000)
    try {
      expect(await runLeadAdsQueue()).toBe(0)
      slow.mockRestore()
      await notify('2')
      mocks.read.mockImplementation(async () => {
        vi.setSystemTime(Date.now() + LEAD_ADS.orcamentoMs + 1000)
        return answer
      })
      expect(await runLeadAdsQueue()).toBe(1)
      expect((await MarketingMetaReceipt.findById(_id).lean())!.leadgenId).toBeNull()
      expect(await receiptOf()).toMatchObject({ leadId: null, estado: 'recebido' })
      // E o novo não perde a vez dele.
      for (let i = 0; i < 2; i++) await runLeadAdsQueue()
      expect((await receiptOf()).leadId).not.toBeNull()
    } finally {
      slow.mockRestore()
      vi.useRealTimers()
    }
  })

  it('avisos lentos e sem entrega do próprio vínculo não impedem a consulta à Meta: a ficha termina', async () => {
    await seedLink()
    const fails = fichaFails()
    const stopped = await deliver('1')
    fails.mockRestore()
    expect([Boolean(stopped.leadgenId), Boolean(stopped.vinculoContatoId)]).toEqual([true, true])
    await MarketingMetaReceipt.updateOne({ _id: stopped._id }, { $set: { proximaEm: new Date(1) } })
    mocks.read.mockClear()
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 1000 })
    try {
      mocks.company.mockImplementation(async () => {
        vi.setSystemTime(Date.now() + LEAD_ADS.orcamentoMs + 1000)
        return false
      })
      expect(await runLeadAdsQueue()).toBe(1)
    } finally {
      vi.useRealTimers()
    }
    expect(mocks.read).toHaveBeenCalledTimes(1)
    expect(await receiptOf()).toMatchObject({ leadgenId: null, fichaPendente: [], vinculoContatoId: stopped.vinculoContatoId, proximaEm: expect.any(Date) })
  })

  it.each([
    ['a da mensagem mais recente', 60_000],
    ['no empate, sempre a mesma', 0],
  ])('contato com conversas de responsáveis diferentes: a carteira segue %s, e não a ordem do banco', async (_, diferenca) => {
    const { contact, conversation } = await seedLink()
    const antiga = new Date(Date.now() - 3_600_000)
    await Conversation.updateOne({ _id: conversation }, { $set: { ultimaMensagemEm: antiga } })
    const responsavelId = new Types.ObjectId()
    await Conversation.collection.insertOne({ _id: new Types.ObjectId(), companyId, contactId: contact, clientId: null, whatsappNumberId: new Types.ObjectId(), responsavelId, filialId: null, naoLidas: [], ultimaMensagemEm: new Date(antiga.getTime() + diferenca) } as never)
    await deliver('1')
    expect((await Client.findOne().lean())!.vendedorId).toEqual(responsavelId)
  })

  it.each(['primeira tentativa', 'retomada'])('vendedor atribuído pela equipe entre a leitura e a gravação da carteira é preservado (na %s)', async (momento) => {
    const { conversation } = await seedLink()
    if (momento === 'retomada') {
      const spy = fichaFails()
      await deliver('1')
      spy.mockRestore()
    }
    const manual = new Types.ObjectId()
    const real = Client.findOne.bind(Client) as (...args: unknown[]) => { select: (fields: string) => { lean: () => Promise<unknown> }; lean: () => Promise<unknown> }
    let interleaved = 0
    const spy = vi.spyOn(Client as never, 'findOne' as never) as unknown as { mockImplementation: (run: unknown) => unknown; mockRestore: () => void }
    spy.mockImplementation((...args: unknown[]) => {
      const query = real(...args)
      const select = query.select.bind(query)
      query.select = (fields) => {
        const selected = select(fields)
        if (fields !== '_id vendedorId filialId bolsao') return selected
        return { lean: async () => (await Client.collection.updateOne({ companyId }, { $set: { vendedorId: manual } }), (interleaved += 1), real(...args).lean()) }
      }
      return query
    })
    if (momento === 'retomada') await processReceiptById((await receiptOf())._id, new Date(Date.now() + 86_400_000))
    else await deliver('1')
    spy.mockRestore()
    expect(interleaved).toBe(1)
    expect((await Client.findOne().lean())!.vendedorId).toEqual(manual)
    expect((await Conversation.findById(conversation).lean())!.responsavelId).not.toEqual(manual)
    expect((await receiptOf()).vinculoContatoId).toBeNull()
  })

  it.each(['conversation-updated', 'client-bolsao-changed', 'lead-moved'])('Pusher fora do ar (%s): a ficha e a origem terminam, e o aviso se repete até sair', async (evento) => {
    const { conversation } = await seedLink()
    const { publishCompanyEvent } = await vi.importActual<typeof import('@/lib/pusher/channels')>('@/lib/pusher/channels')
    mocks.company.mockImplementation(publishCompanyEvent)
    mocks.trigger.mockReset().mockImplementation(async (_: string[], event: string) => {
      if (event === evento) throw new Error('fora do ar')
    })
    const first = await deliver('1')
    expect(first).toMatchObject({ estado: 'vinculado', camposPendentes: [], origemPendente: false, leadgenId: null, vinculoContatoId: expect.anything(), proximaEm: expect.any(Date) })
    await processReceiptById(first._id, first.proximaEm!)
    const second = (await receiptOf())!
    expect(second.vinculoContatoId).not.toBeNull()
    expect(second.proximaEm!.getTime()).toBeGreaterThan(first.proximaEm!.getTime())

    mocks.trigger.mockReset().mockResolvedValue(undefined)
    await processReceiptById(first._id, second.proximaEm!)
    expect(mocks.trigger.mock.calls.map(([, event]) => event)).toContain(evento)
    expect(await linkTrace(conversation, first.leadId)).toMatchObject({ pilulas: 1, eventos: 1 })
    expect(await receiptOf()).toMatchObject({ vinculoContatoId: null, proximaEm: null })
  })

  it.each(['lead', 'conversa'])('vínculo que para antes de chegar ao lead (falha em: %s) é concluído na retomada, sem outra oportunidade', async (ponto) => {
    const { contact, conversation, stopped } = await stopLink(ponto)
    // O cliente e o vínculo do contato já valem; o lead ficou para trás e o recebimento volta à fila.
    const client = (await Client.findOne().lean())!
    expect((await Contact.findById(contact).lean())!.clientId).toEqual(client._id)
    expect((await Lead.findById(stopped.leadId).lean())!.clientId).toBeNull()
    expect(stopped).toMatchObject({ estado: 'vinculado', proximaEm: expect.any(Date) })

    await processReceiptById(stopped._id, stopped.proximaEm!)
    expect(await Lead.findById(stopped.leadId).lean()).toMatchObject({ clientId: client._id, contactId: contact })
    expect((await Conversation.findById(conversation).lean())!.clientId).toEqual(client._id)
    expect(await MarketingMetaReceipt.findById(stopped._id).lean()).toMatchObject({ motivo: null, camposPendentes: [], leadgenId: null, clientId: client._id })
    expect([await Lead.countDocuments(), await Client.countDocuments(), await Contact.countDocuments()]).toEqual([1, 1, 1])
  })

  it('a origem concluída na retomada só é avisada a quem alcança o recebimento, sem nada nos canais gerais', async () => {
    const [seller, filialId] = [String(new Types.ObjectId()), new Types.ObjectId()]
    mocks.eligible.add(seller)
    await seedForm({ distribuicao: 'fixo', vendedorId: seller })
    const root = `private-company-${companyId}-marketing-receipts`
    for (const [id, answers] of [['1', submission(ANA, checked)], ['2', submission({ full_name: 'Bia', phone: '41988887777' })]] as const) {
      mocks.read.mockResolvedValue(answers)
      mocks.form.mockResolvedValueOnce({ ok: false, falha: 'temporaria' })
      const waiting = await deliver(id)
      if (id === '2') await MarketingMetaReceipt.updateOne({ _id: waiting._id }, { $set: { origemPendente: true, leadgenId: encryptSecret(id), proximaEm: new Date(0) } })
      await Lead.collection.updateOne({ _id: waiting.leadId! }, { $set: { filialId, ...(id === '2' ? { 'origemMarketing.aquisicao': null } : {}) } })
      mocks.publish.mockReset()
      mocks.company.mockReset()
      await processReceiptById(waiting._id, waiting.proximaEm ?? new Date())
      expect((await Lead.findById(waiting.leadId).lean())!.origemMarketing?.aquisicao).toMatchObject({ classificacao: id === '1' ? 'formulario_meta' : 'restrita' })
      expect(mocks.company).not.toHaveBeenCalled()
      expect(mocks.publish.mock.calls.map((call) => call.slice(0, 3))).toEqual([[[root, `${root}-all-all`, `${root}-all-${seller}`, `${root}-${filialId}-all`, `${root}-${filialId}-${seller}`], 'marketing-lead-ads-updated', {}]])
    }
  })

  it('corrigir o destino de uma pergunta pendente grava no campo novo; tirar do mapeamento dispensa', async () => {
    await seedForm()
    const client = await seedClient({ email: null, cidade: null })
    mocks.read.mockResolvedValue(submission({ ...ANA, email: 'Curitiba' }))
    const first = await deliver('1')
    expect(first).toMatchObject({ estado: 'vinculado', camposPendentes: ['E-mail'], leadgenId: expect.anything() })
    const { _id, versao, configuracao } = (await MarketingMetaForm.findOne().lean())!
    const base = { coluna: 'prospeccao', filialId: null, distribuicao: 'sem_responsavel', alternativa: null, vendedorId: null, rodizio: [], autorizacoes: [] } as const
    const campos = configuracao!.campos.map(({ pergunta, destino }) => ({ pergunta, destino: pergunta === 'email' ? 'cidade' : destino }))
    await configureForm(ctx, String(_id), { versao, configuracao: { ...base, campos } as never })
    await recoverReceipt(ctx, String(first._id))
    await processReceiptById(first._id, new Date(Date.now() + 1000))
    expect(await Client.findById(client).lean()).toMatchObject({ cidade: 'Curitiba', email: null })
    expect(await MarketingMetaReceipt.findById(first._id).lean()).toMatchObject({ camposPendentes: [], fichaPendente: [], leadgenId: null })

    await MarketingMetaForm.updateOne({}, { $set: { 'configuracao.campos.3.destino': 'email' } })
    const second = await deliver('2')
    expect(second.camposPendentes).toEqual(['E-mail'])
    await MarketingMetaForm.updateOne({}, { $pull: { 'configuracao.campos': { pergunta: 'email' } } })
    await recoverReceipt(ctx, String(second._id))
    await processReceiptById(second._id, new Date(Date.now() + 1000))
    expect(await MarketingMetaReceipt.findById(second._id).lean()).toMatchObject({ camposPendentes: [], leadgenId: null })
  })

  it('a mudança do recebimento só é publicada para quem alcança a oportunidade', async () => {
    const [seller, filialId] = [String(new Types.ObjectId()), new Types.ObjectId()]
    mocks.eligible.add(seller)
    await seedForm({ distribuicao: 'fixo', vendedorId: seller })
    const { leadId, _id } = await deliver('1')
    await Lead.collection.updateOne({ _id: leadId! }, { $set: { filialId } })
    await MarketingMetaReceipt.updateOne({ _id }, { $set: { camposPendentes: ['E-mail'], fichaPendente: [{ pergunta: 'email', destino: 'email' }], leadgenId: encryptSecret('1') } })
    mocks.publish.mockReset()
    await recoverReceipt(ctx, String(_id))
    const root = `private-company-${companyId}-marketing-receipts`
    expect(mocks.publish.mock.calls.map((call) => call[0])).toEqual([[root, `${root}-all-all`, `${root}-all-${seller}`, `${root}-${filialId}-all`, `${root}-${filialId}-${seller}`]])
    expect(mocks.publish.mock.calls[0][2]).toEqual({})
  })

  it('falha da Meta fica na fila; a recuperação conclui sem duplicar', async () => {
    await seedForm()
    mocks.read.mockResolvedValueOnce({ ok: false, falha: 'temporaria' })
    const waiting = await deliver('1')
    expect(waiting).toMatchObject({ estado: 'retentativa', tentativas: 1 })
    expect(waiting.proximaEm!.getTime()).toBeGreaterThan(Date.now())
    await recoverReceipt(ctx, String(waiting._id))
    await processReceiptById(waiting._id, new Date(Date.now() + 1000))
    expect((await receiptOf()).estado).toBe('vinculado')
    await expect(recoverReceipt(ctx, String(waiting._id))).rejects.toMatchObject({ status: 409 })
    expect(await Lead.countDocuments()).toBe(1)
  })

  it('acesso recusado pede reconexão da página e outra empresa não alcança o recebimento', async () => {
    await seedForm()
    mocks.read.mockResolvedValue({ ok: false, falha: 'acesso' })
    const blocked = await deliver('1')
    expect(blocked.estado).toBe('reconexao')
    expect((await MarketingMetaPage.findOne().lean())!.estado).toBe('reconectar')
    await expect(recoverReceipt({ ...ctx, companyId: String(new Types.ObjectId()) } as CompanyContext, String(blocked._id))).rejects.toMatchObject({ status: 404 })
  })

  it('sem a caixa marcada a oportunidade entra e a origem fica restrita', async () => {
    await seedForm()
    const saved = await deliver('1')
    expect((await Lead.findById(saved.leadId).lean())!.origemMarketing?.aquisicao).toMatchObject({ classificacao: 'restrita' })
    expect([await MarketingConsent.countDocuments(), await MarketingInteraction.countDocuments(), await MarketingEvidence.countDocuments()]).toEqual([0, 0, 0])
  })

  it('caixa marcada registra a manifestação e a origem; o id original só segue cifrado na evidência', async () => {
    await seedForm()
    mocks.read.mockResolvedValue(submission(ANA, checked))
    const saved = await deliver('900719925474099')
    expect(await MarketingConsent.findOne().lean()).toMatchObject({ finalidade: 'atribuicao', estado: 'autorizada', fonte: 'formulario', textoVersao: 1, manifestadaEm: saved.submetidaEm })
    expect(await MarketingInteraction.findOne().lean()).toMatchObject({ classificacao: 'formulario_meta', natureza: 'aquisicao', canal: 'formulario_meta', plataforma: 'Instagram', pagina: 'Loja', campanha: { id: 'c1', nome: 'Verão' } })
    expect((await Lead.findById(saved.leadId).lean())!.origemMarketing?.aquisicao).toMatchObject({ classificacao: 'formulario_meta' })
    expect(await MarketingEvidence.countDocuments()).toBe(1)
    for (const model of [MarketingEvidence, MarketingInteraction, MarketingMetaReceipt, Lead, Contact]) expect(JSON.stringify(await model.collection.find().toArray())).not.toContain('900719925474099')
  })

  it('eliminação no meio não é desfeita pela retomada da origem', async () => {
    await seedForm()
    mocks.read.mockResolvedValue(submission(ANA, checked))
    const saved = await deliver('1')
    await eraseContactMarketing(ctx, String(saved.contactId))
    await MarketingMetaReceipt.updateOne({ _id: saved._id }, { $set: { origemPendente: true, leadgenId: encryptSecret('1'), proximaEm: new Date(0) } })
    await processReceiptById(saved._id)
    expect(await MarketingInteraction.countDocuments()).toBe(0)
    expect(await MarketingConsent.countDocuments({ estado: 'autorizada' })).toBe(0)
    expect(await Lead.countDocuments()).toBe(1)
  })

  it('vencido o prazo, os dados de recuperação somem e a repetição continua reconhecida', async () => {
    await seedForm()
    mocks.read.mockResolvedValue({ ok: false, falha: 'temporaria' })
    const { _id } = await deliver('1')
    const late = new Date(Date.now() + 8 * 86_400_000)
    mocks.read.mockClear()
    await processReceiptById(_id, late)
    expect(mocks.read).not.toHaveBeenCalled()
    expect(await expireReceipts(late)).toBe(1)
    expect(await receiptOf()).toMatchObject({ estado: 'expirado', leadgenId: null, proximaEm: null })
    expect(await notify('1')).toBe(0)
  })

  it('ficha pendente: outra pessoa no mapeamento novo ou opt-out não gravam nada; a mesma pessoa completa só o que faltava', async () => {
    await seedForm()
    const client = await seedClient({ email: null, cidade: null })
    const { _id } = await deliver('1')
    const pending = () => MarketingMetaReceipt.updateOne({ _id }, { $set: { camposPendentes: ['E-mail'], fichaPendente: [{ pergunta: 'email', destino: 'email' }], leadgenId: encryptSecret('1'), proximaEm: new Date(0) } })
    const answers = async () => (await Client.findById(client).lean())!

    await pending()
    mocks.read.mockResolvedValue(submission({ full_name: 'Bia', phone: '41988887777', email: 'bia@x.co' }))
    await processReceiptById(_id)
    expect((await answers()).email).toBeNull()
    expect(await receiptOf()).toMatchObject({ estado: 'vinculado', motivo: 'identidade_divergente', camposPendentes: ['E-mail'], proximaEm: null })

    await pending()
    await Contact.collection.updateMany({}, { $set: { optOutEm: new Date() } })
    mocks.read.mockResolvedValue(submission({ ...ANA, email: 'ana@x.co' }))
    await processReceiptById(_id)
    expect((await answers()).email).toBeNull()
    expect(await receiptOf()).toMatchObject({ motivo: 'opt_out_ficha', leadgenId: null })

    await pending()
    await Contact.collection.updateMany({}, { $set: { optOutEm: null } })
    await MarketingMetaForm.updateOne({}, { $set: { 'configuracao.campos.0.destino': 'cidade' } })
    await processReceiptById(_id)
    expect(await answers()).toMatchObject({ email: 'ana@x.co', cidade: null })
    expect(await receiptOf()).toMatchObject({ motivo: null, camposPendentes: [], leadgenId: null })
  })

  it('sem a estrutura confirmada, a oportunidade entra e a autorização espera; texto trocado não vira prova', async () => {
    await seedForm()
    mocks.read.mockResolvedValue(submission(ANA, checked))
    mocks.form.mockResolvedValue({ ok: false, falha: 'temporaria' })
    const waiting = await deliver('1')
    expect(waiting).toMatchObject({ estado: 'vinculado', origemPendente: true, leadgenId: expect.anything(), proximaEm: expect.any(Date) })
    expect([await Lead.countDocuments(), await MarketingConsent.countDocuments(), await MarketingInteraction.countDocuments()]).toEqual([1, 0, 0])
    mocks.form.mockResolvedValue({ ok: true, data: structure('Outro texto') })
    await processReceiptById(waiting._id, waiting.proximaEm!)
    expect(await receiptOf()).toMatchObject({ origemPendente: false, leadgenId: null })
    expect([await Lead.countDocuments(), await MarketingConsent.countDocuments(), await MarketingInteraction.countDocuments()]).toEqual([1, 0, 0])
  })

  it('recusa registrada ao mesmo tempo que a primeira autorização sempre prevalece', async () => {
    await seedForm()
    mocks.read.mockResolvedValue(submission(ANA, checked))
    mocks.form.mockResolvedValueOnce({ ok: false, falha: 'temporaria' })
    const { _id, contactId, proximaEm, submetidaEm } = await deliver('1')
    // Segura as duas gravações no mesmo ponto: sem a disputa pelo contato, nenhuma enxergaria a outra.
    const create = MarketingConsent.create.bind(MarketingConsent)
    let arrived = 0
    let open = () => {}
    const both = new Promise<void>((resolve) => (open = resolve))
    const spy = vi.spyOn(MarketingConsent, 'create').mockImplementation((async (...args: Parameters<typeof create>) => {
      const saved = await create(...args)
      if (++arrived === 2) open()
      await Promise.race([both, new Promise((resolve) => setTimeout(resolve, 400))])
      return saved
    }) as never)
    const refusal = { finalidade: 'atribuicao', manifestacao: 'recusada', fonte: 'whatsapp', manifestadaEm: new Date(submetidaEm.getTime() + 500).toISOString(), textoVersao: 0, evidenciaRef: 'conversa' } as const
    await Promise.all([processReceiptById(_id, proximaEm!), registerConsent(ctx, String(contactId), refusal, new Date(submetidaEm.getTime() + 2000))])
    spy.mockRestore()
    expect(await MarketingConsent.countDocuments({ estado: 'recusada' })).toBe(1)
    expect([await MarketingConsent.countDocuments({ estado: 'autorizada' }), await MarketingInteraction.countDocuments({ bloqueadaEm: null }), await MarketingEvidence.countDocuments()]).toEqual([0, 0, 0])
    expect((await Lead.findOne().lean())!.origemMarketing?.aquisicao?.campanha ?? null).toBeNull()
  })

  it('a eliminação acompanha o contato mesclado: envio anterior a ela não recria a autorização', async () => {
    await seedForm()
    const first = await deliver('1')
    mocks.read.mockResolvedValue({ ok: false, falha: 'temporaria' })
    const waiting = await deliver('2')
    await eraseContactMarketing(ctx, String(first.contactId))
    const client = await seedClient()
    await linkContact(ctx, String(first.contactId), { clientId: String(client) })
    const survivor = (await Contact.findOne({ clientId: client }).lean())!
    expect([await Contact.countDocuments(), survivor.marketingEliminadoEm]).toEqual([1, expect.any(Date)])
    mocks.read.mockResolvedValue(submission(ANA, checked))
    await processReceiptById(waiting._id, waiting.proximaEm!)
    expect(await MarketingMetaReceipt.findById(waiting._id).lean()).toMatchObject({ estado: 'vinculado', contactId: survivor._id, origemPendente: false })
    expect([await MarketingConsent.countDocuments({ estado: 'autorizada' }), await MarketingInteraction.countDocuments()]).toEqual([0, 0])
  })

  it('a conversão do lead espera a origem do formulário e só então é avaliada', async () => {
    mocks.finalidades = ['atribuicao', 'compartilhamento']
    await seedForm()
    await MarketingEventVersion.create({ companyId, definitionId: new Types.ObjectId(), versao: 1, nome: 'Lead', acontecimento: 'criacao_lead', referencia: null, ativo: true, inicio: new Date(0), fim: null, autor: 'a' })
    mocks.read.mockResolvedValue(submission(ANA, checked))
    mocks.form.mockResolvedValueOnce({ ok: false, falha: 'temporaria' })
    const waiting = await deliver('1')
    await runConversionsRoutine()
    expect(await MarketingConversion.findOne().lean()).toMatchObject({ situacao: 'pendente' })
    expect((await MarketingConversionDelivery.findOne().lean())!.concluidaEm ?? null).toBeNull()
    await processReceiptById(waiting._id, waiting.proximaEm!)
    await MarketingConversionDelivery.updateMany({}, { $set: { 'marketing.proximaEm': new Date(0) } })
    await runConversionsRoutine()
    const saved = (await MarketingConversion.findOne().lean())!
    expect(saved.situacao).not.toBe('pendente')
    expect(saved.impedimentos).not.toContain('sem_origem')
    expect((await MarketingConversionDelivery.findOne().lean())!.concluidaEm).toBeInstanceOf(Date)
  })

  it('prazo global menor vale na hora, para o que chega e para o que já estava guardado', async () => {
    await seedForm()
    mocks.read.mockResolvedValue({ ok: false, falha: 'temporaria' })
    const old = await deliver('1')
    const recebidaEm = new Date(Date.now() - 2 * 86_400_000)
    await MarketingMetaReceipt.updateOne({ _id: old._id }, { $set: { recebidaEm, proximaEm: new Date(0) } })
    const prazos = { ...FACTORY_POLICY.prazos, retencaoEvidencias: 1 }
    mocks.policy = { versao: 1, prazos, revisoes: [{ versao: 1, prazos, em: new Date() }] }
    mocks.read.mockClear()
    await processReceiptById(old._id)
    expect(mocks.read).not.toHaveBeenCalled()
    await expect(recoverReceipt(ctx, String(old._id))).rejects.toMatchObject({ status: 409 })
    expect((await listReceipts(ctx, { page: 1, limit: 20, estado: 'expirado' } as never)).itens).toMatchObject([{ estado: 'expirado', podeRecuperar: false, expiraEm: null }])
    expect((await listReceipts(ctx, { page: 1, limit: 20, pendentes: true } as never)).total).toBe(0)
    await notify('2')
    const fresh = await receiptOf()
    expect(fresh.expiraEm.getTime() - fresh.recebidaEm.getTime()).toBe(86_400_000)
    expect(await expireReceipts()).toBe(1)
  })

  it('resposta do token antigo que chega depois da reconexão não prende o recebimento', async () => {
    await seedForm()
    mocks.read.mockImplementationOnce(async () => {
      await MarketingMetaPage.updateOne({}, { $set: { accessToken: encryptSecret('novo'), estado: 'operacional' } })
      return { ok: false, falha: 'acesso' }
    })
    const saved = await deliver('1')
    expect(saved).toMatchObject({ estado: 'retentativa', proximaEm: expect.any(Date) })
    expect((await MarketingMetaPage.findOne().lean())!.estado).toBe('operacional')
    await processReceiptById(saved._id, new Date(Date.now() + 1000))
    expect((await receiptOf()).estado).toBe('vinculado')
  })

  it('perfil limitado a uma filial ou à carteira não recebe pendências nem o destino', async () => {
    const seller = String(new Types.ObjectId())
    mocks.eligible.add(seller)
    await seedForm({ distribuicao: 'fixo', vendedorId: new Types.ObjectId(seller) })
    mocks.read.mockResolvedValue(submission({ full_name: 'Bia' }))
    await deliver('1')
    const { _id } = (await MarketingMetaForm.findOne().lean())!
    expect((await listForms(ctx))[0].pendencias).toBe(1)
    expect(await getForm(ctx, String(_id))).toMatchObject({ pendencias: 1, configuracao: { vendedorId: seller } })
    // Configura e alcança todas as filiais, mas só a própria carteira: também não administra.
    const portfolio = { ...ctx, auth: { ...ctx.auth, roles: [role(['empresa', 'carteira'])] } } as unknown as CompanyContext
    expect(await getForm(portfolio, String(_id))).toMatchObject({ pendencias: null, configuracao: null, colunas: [], filiais: [], vendedores: [] })
    await expect(simulateForm(portfolio, String(_id), { respostas: [] })).rejects.toMatchObject({ status: 403 })
    for (const dimension of ['filial', 'carteira']) {
      const limited = { ...ctx, can: (key: string) => key !== 'marketing.configure', scope: async () => ({ allowed: true, dimensions: { [dimension]: { kind: 'values', values: ['x'] } } }) } as unknown as CompanyContext
      expect((await listForms(limited))[0].pendencias).toBeNull()
      const detail = await getForm(limited, String(_id))
      expect(detail).toMatchObject({ pendencias: null, configuracao: null, colunas: [], filiais: [], vendedores: [], mapeamento: { campos: expect.any(Array) } })
      expect(JSON.stringify(detail)).not.toContain(seller)
    }
  })

  it('telemetria conta cada recebimento, pendência e resolução uma vez', async () => {
    await seedForm()
    mocks.read.mockResolvedValue({ ok: false, falha: 'temporaria' })
    const waiting = await deliver('1')
    await notify('1')
    await processReceiptById(waiting._id, waiting.proximaEm!)
    expect(mocks.facts).toEqual(['recebido', 'temporaria'])
    mocks.read.mockResolvedValue(submission(ANA))
    await processReceiptById(waiting._id, (await receiptOf()).proximaEm!)
    await processReceiptById(waiting._id, new Date(Date.now() + 86_400_000))
    expect(mocks.facts).toEqual(['recebido', 'temporaria', 'consultado', 'criado', 'recuperado'])
    mocks.facts = []
    await deliver('2')
    expect(mocks.facts).toEqual(['recebido', 'consultado', 'reaproveitado'])
  })

  it('coletor com defeito não interfere na oportunidade', async () => {
    const runtime = globalThis as unknown as { zaturnoMetrics?: unknown }
    const before = runtime.zaturnoMetrics
    const broken = vi.fn(() => { throw new Error('coleta') })
    runtime.zaturnoMetrics = { countLeadAds: broken, observe: broken, observeLeadAdsDelay: broken }
    try {
      await seedForm()
      expect(await deliver('1')).toMatchObject({ estado: 'vinculado', criado: true })
      expect(broken).toHaveBeenCalled()
      expect(await Lead.countDocuments()).toBe(1)
    } finally {
      runtime.zaturnoMetrics = before
    }
  })
})
