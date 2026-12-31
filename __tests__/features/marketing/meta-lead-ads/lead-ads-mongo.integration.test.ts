import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import mongoose, { Types } from 'mongoose'

/**
 * Formulários da Meta contra um MongoDB REAL (ZC-96): repetição, corrida, rodízio e retomada dependem do banco. Só roda
 * com `MONGODB_TEST_URI` (replica set, por causa da transação); usa um banco descartável e apaga-o ao final.
 */
const URI = process.env.MONGODB_TEST_URI
const mocks = vi.hoisted(() => ({ read: vi.fn(), eligible: new Set<string>(), finalidades: ['atribuicao'] as string[] }))

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/logger', () => ({ loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }), logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: vi.fn() }))
vi.mock('@/lib/pusher/channels', async (original) => ({ ...(await original<object>()), publishCompanyEvent: vi.fn(), publishToChannels: vi.fn() }))
vi.mock('@/lib/after-response', () => ({ runAfterResponse: vi.fn() }))
vi.mock('@/features/marketing/services/settings-service', async (original) => ({
  ...(await original<object>()),
  loadMarketingSettings: async () => ({ ativo: true, finalidades: mocks.finalidades, textos: [] }),
  marketingPlanAvailability: async () => ({ available: true, reason: null }),
}))
vi.mock('@/features/users/services/company-members', async (original) => ({ ...(await original<object>()), isCompanyMember: async (_: string, id: string) => mocks.eligible.has(id) }))
vi.mock('@/features/conversations/services/seller-eligibility', async (original) => ({ ...(await original<object>()), receivingScope: async () => 'global' }))
vi.mock('@/features/marketing/meta-lead-ads/graph/api', async (original) => ({ ...(await original<object>()), readSubmission: mocks.read, readForm: async () => ({ ok: false, falha: 'temporaria' }) }))

import { Client } from '@/lib/db/models/Client'
import { Company } from '@/lib/db/models/Company'
import { Contact } from '@/lib/db/models/Contact'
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
import { eraseContactMarketing } from '@/features/marketing/services/privacy-service'
import { storeSubmission } from '@/features/marketing/meta-lead-ads/services/intake-service'
import { expireReceipts, processReceiptById } from '@/features/marketing/meta-lead-ads/services/processing'
import { recoverReceipt } from '@/features/marketing/meta-lead-ads/services/receipt-service'

const companyId = new Types.ObjectId()
const ctx = { companyId: String(companyId), auth: { userId: String(new Types.ObjectId()), authId: 'a' }, can: () => true, scopedFilter: () => ({ companyId }), scope: async () => ({ allowed: true, dimensions: {} }) } as unknown as CompanyContext
const questions = [['full_name', 'FULL_NAME', 'nome'], ['phone', 'PHONE', 'celular'], ['cpf', 'CPF', 'documento'], ['email', 'EMAIL', 'email']]
const TEXT = 'Autorizo o uso publicitário'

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
async function deliver(id: string) {
  await notify(id)
  const { _id } = await receiptOf()
  await processReceiptById(_id, new Date())
  return (await MarketingMetaReceipt.findById(_id).lean())!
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
    for (const model of [Company, Client, Contact, Lead, LeadEvent, MarketingConsent, MarketingEvidence, MarketingInteraction, MarketingMetaForm, MarketingMetaPage, MarketingMetaReceipt]) await model.collection.deleteMany({})
    await Company.collection.insertOne({ _id: companyId, slug: 'acme', nome: 'Acme', ativa: true })
    mocks.eligible.clear()
    mocks.finalidades = ['atribuicao']
    mocks.read.mockReset().mockResolvedValue(submission(ANA))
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
    expect([await Lead.countDocuments(), await LeadEvent.countDocuments()]).toEqual([0, 0])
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
})
