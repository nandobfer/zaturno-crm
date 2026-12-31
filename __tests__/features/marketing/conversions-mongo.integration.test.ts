import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import mongoose, { Types } from 'mongoose'

/**
 * Conversões (ZC-95) contra um MongoDB REAL: gravação conjunta, unicidade, reserva, mescla e eliminação dependem do
 * banco. Só roda com `MONGODB_TEST_URI` (replica set); usa um banco descartável e apaga-o ao final.
 */

const URI = process.env.MONGODB_TEST_URI
const MINUTE = 60_000
const DAY = 86_400_000
const BASE = Date.now() - 120 * MINUTE
const at = (minute: number) => new Date(BASE + minute * MINUTE)

const hooks = vi.hoisted(() => ({ beforeTransaction: null as (() => Promise<unknown>) | null }))
vi.mock('@/lib/db/transaction', async (original) => {
  const real = await original<typeof import('@/lib/db/transaction')>()
  const inTransaction: typeof real.inTransaction = async (run) => {
    const hook = hooks.beforeTransaction
    hooks.beforeTransaction = null
    await hook?.()
    return real.inTransaction(run)
  }
  return { ...real, inTransaction }
})
vi.mock('@/lib/after-response', () => ({ runAfterResponse: vi.fn() }))
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/logger', () => ({ loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }), logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: vi.fn() }))
vi.mock('@/lib/pusher/channels', async (original) => ({ ...(await original<object>()), publishCompanyEvent: vi.fn(), publishToChannels: vi.fn() }))
vi.mock('@/features/marketing/services/settings-service', async (original) => ({ ...(await original<object>()), marketingPlanAvailability: async () => ({ available: true, reason: null }) }))

import { Appointment } from '@/lib/db/models/Appointment'
import { Contact } from '@/lib/db/models/Contact'
import { Lead } from '@/lib/db/models/Lead'
import { LeadEvent } from '@/lib/db/models/LeadEvent'
import { MarketingConsent } from '@/lib/db/models/MarketingConsent'
import { MarketingConversion } from '@/lib/db/models/MarketingConversion'
import { MarketingConversionAttempt } from '@/lib/db/models/MarketingConversionAttempt'
import { MarketingConversionDelivery } from '@/lib/db/models/MarketingConversionDelivery'
import { MarketingConversionRevision } from '@/lib/db/models/MarketingConversionRevision'
import { MarketingEventDefinition } from '@/lib/db/models/MarketingEventDefinition'
import { MarketingEventVersion } from '@/lib/db/models/MarketingEventVersion'
import { MarketingInteraction } from '@/lib/db/models/MarketingInteraction'
import { MarketingSettings } from '@/lib/db/models/MarketingSettings'
import { Quote } from '@/lib/db/models/Quote'
import { conversionIndexPlan, marketingConversionsMigration } from '@/lib/db/migrations/marketing-conversions'
import { inTransaction } from '@/lib/db/transaction'
import type { ILead } from '@/lib/db/models/Lead'
import type { IMarketingConversion } from '@/lib/db/models/MarketingConversion'
import type { CompanyContext } from '@/lib/auth/context'
import { DEFAULT_FUNNEL_BOARD } from '@/features/funnel/board'
import { updateAppointment } from '@/features/agenda/services/appointment-service'
import { recordAttempt } from '@/features/marketing/conversions/services/conversion-simulator'
import { moveScopedLead } from '@/features/funnel/services/lead-service'
import { createLead } from '@/features/funnel/services/lead-creation-service'
import { recordLeadEvent, type LeadEventInput } from '@/features/funnel/services/lead-access'
import { newMarker } from '@/features/marketing/conversions/marker'
import { runConversionsRoutine } from '@/features/marketing/conversions/services/conversion-processor'
import { buildDeliveryRequest, evaluateForDestination } from '@/features/marketing/conversions/services/delivery-request'
import { LOCAL_CONNECTOR, type DestinationConnector } from '@/features/marketing/conversions/destination-contract'
import { getLeadConversion, listLeadConversions } from '@/features/marketing/conversions/services/conversion-query'
import { simulateLeadConversion } from '@/features/marketing/conversions/services/conversion-preview'
import { processLeadEvent } from '@/features/marketing/conversions/services/lead-facts'
import { mergeConversions } from '@/features/marketing/conversions/services/occurrence-merge'
import { MARKETING_POLICY_ID, MarketingPolicy } from '@/lib/db/models/MarketingPolicy'
import { claimNext, LostReservation } from '@/features/marketing/conversions/services/queue'
import { endAuthorizations } from '@/features/marketing/services/consent-service'
import { getRetentionPolicy, previewPolicy } from '@/features/marketing/services/policy-service'
import { eraseContactMarketing } from '@/features/marketing/services/privacy-service'
import { runMarketingRoutine } from '@/features/marketing/services/retention-service'

const companyId = new Types.ObjectId()
const ctxOf = (company = companyId, denied: string[] = [], userId = String(new Types.ObjectId())) =>
  ({
    companyId: String(company), auth: { userId, subjectId: userId, authId: 'a', user: { nome: 'Ana' } }, can: (key: string) => !denied.includes(key),
    scopedFilter: async () => ({ companyId: company }), scope: async () => ({ allowed: true, dimensions: {} }),
  }) as unknown as CompanyContext

async function seedDefinition(acontecimento: string, referencia: string | null = null) {
  const _id = await seedVersion(acontecimento, referencia)
  await MarketingEventDefinition.collection.insertOne({ _id, companyId, chave: String(_id), nome: 'Evento', descricao: '', acontecimento, referencia, ativo: true, versao: 1, createdBy: 'a', updatedBy: 'a', createdAt: at(0), updatedAt: at(0) } as never)
  return _id
}

async function seedQuote(leadId: Types.ObjectId, subtotals: number[]) {
  const itens = subtotals.map((subtotal, index) => ({ _id: new Types.ObjectId(), descricao: `Item ${index}`, unidade: 'un', quantidade: 1, precoUnitario: subtotal, subtotal, aceito: null }))
  const _id = new Types.ObjectId()
  await Quote.collection.insertOne({ _id, companyId, leadId, clientId: new Types.ObjectId(), codigo: String(_id), itens, total: subtotals.reduce((sum, value) => sum + value, 0), moeda: 'BRL', status: 'aberta', itensAlteradosEm: null, createdAt: at(1) } as never)
  return { _id, itens: itens.map((item) => String(item._id)) }
}
const convert = async (leadId: Types.ObjectId, itensAceitos: string[]) =>
  moveScopedLead(ctxOf(), (await Lead.findById(leadId).lean()) as ILead, { etapa: 'convertido', caminho: 'card', itensAceitos } as never, { board: DEFAULT_FUNNEL_BOARD, publish: false })

async function seedVersion(acontecimento: string, referencia: string | null = null, extra: Record<string, unknown> = {}) {
  const definitionId = new Types.ObjectId()
  await MarketingEventVersion.create({ companyId, definitionId, versao: 1, nome: `Evento ${acontecimento}`, acontecimento, referencia, ativo: true, inicio: at(0), fim: null, autor: 'a', ...extra })
  return definitionId
}

async function seedContact(purposes: string[] = ['atribuicao', 'compartilhamento']) {
  const _id = new Types.ObjectId()
  await Contact.collection.insertOne({ _id, companyId, nome: 'Ana', celular: '41999990000', clientId: null } as never)
  for (const finalidade of purposes) {
    await MarketingConsent.create({
      companyId, contactId: _id, finalidade, estado: 'autorizada', fonte: 'whatsapp', textoVersao: 1, evidenciaRef: 'conversa', manifestadaEm: at(-10), registradaEm: at(-10), registradaPor: 'a',
      politicaVersao: 0, validaAte: new Date(BASE + 300 * DAY),
    })
  }
  return _id
}

async function seedLead(extra: Record<string, unknown> = {}) {
  const _id = new Types.ObjectId()
  await Lead.collection.insertOne({ _id, companyId, codigo: String(_id), etapa: 'lead', emAndamento: true, contactId: null, clientId: null, ...extra } as never)
  return _id
}

const event = (leadId: Types.ObjectId, minute: number, extra: Partial<LeadEventInput>) => recordLeadEvent({ companyId: String(companyId), leadId, tipo: 'etapa', de: 'lead', para: 'qualificado', caminho: 'arrastar', userId: null, em: at(minute), ...extra } as LeadEventInput)
const sale = (valor: number) => ({ quoteId: new Types.ObjectId(), valor, moeda: 'BRL' })
const conversions = (filter: Record<string, unknown> = {}) => MarketingConversion.find({ companyId, ...filter }).sort({ ocorridaEm: 1, _id: 1 }).lean()

describe.skipIf(!URI)('conversões no MongoDB real', () => {
  beforeAll(async () => {
    await mongoose.connect(URI!, { dbName: `zc95_conversoes_${Date.now()}_${process.pid}`, autoIndex: false, monitorCommands: true })
    await marketingConversionsMigration.run()
  })
  afterAll(async () => {
    if (mongoose.connection.readyState === 1) await mongoose.connection.dropDatabase()
    await mongoose.disconnect()
  })
  beforeEach(async () => {
    for (const model of Object.values(mongoose.models)) await model.collection.deleteMany({})
    await MarketingSettings.create({ companyId, ativo: true, ativadoEm: at(-60), finalidades: ['atribuicao', 'compartilhamento'], textos: [], versao: 1 })
  })

  it('a migração cria os índices e repete sem erro, inclusive com um equivalente de outro nome', async () => {
    await MarketingConversion.collection.dropIndex('companyId_1_identidade_1')
    await MarketingConversion.collection.createIndex({ companyId: 1, identidade: 1 }, { name: 'outro_nome', unique: true })
    await marketingConversionsMigration.run()
    for (const { model, specs } of conversionIndexPlan()) {
      const keys = (await model.collection.listIndexes().toArray()).map((index) => JSON.stringify(index.key))
      for (const spec of specs) expect(keys).toContain(JSON.stringify(spec.key))
    }
  })

  it('lead e fato nascem juntos: sem o histórico, o lead não fica gravado', async () => {
    const contactId = await seedContact()
    const input = { companyId: String(companyId), clientId: null, contactId, filialId: null, etapa: 'lead', origem: 'inbound', userId: null, authId: null } as never
    const spy = vi.spyOn(LeadEvent, 'create').mockRejectedValueOnce(new Error('queda') as never)
    await expect(createLead(input)).rejects.toThrow('queda')
    spy.mockRestore()
    expect(await Lead.countDocuments({ companyId })).toBe(0)

    await seedVersion('criacao_lead', null, { inicio: at(-30) })
    const { lead } = await createLead(input)
    expect(await LeadEvent.findOne({ leadId: lead._id }).lean()).toMatchObject({ tipo: 'criacao', caminho: 'inbound', marketing: { estado: 'pendente' } })
    await runConversionsRoutine()
    const [saved] = await conversions()
    expect(saved).toMatchObject({ acontecimento: 'criacao_lead', situacao: 'simulado', impedimentos: [], revisao: 1 })
    expect(String(saved!.contactId)).toBe(String(contactId))
  })

  it('volta à coluna não duplica, e o que veio antes da configuração não é reconstruído', async () => {
    await seedVersion('entrada_coluna', 'qualificado')
    const contactId = await seedContact()
    const [fresh, old] = [await seedLead({ contactId }), await seedLead({ contactId })]
    await event(fresh, 1, {})
    await event(fresh, 2, { de: 'qualificado', para: 'lead' })
    await event(fresh, 3, {})
    await event(old, -5, {})
    await event(old, 4, {})
    for (let round = 0; round < 4; round += 1) await runConversionsRoutine(new Date(Date.now() + round * 5 * MINUTE))
    const saved = await conversions()
    expect(saved.map((item) => [String(item.leadId), item.ocorridaEm.getTime()])).toEqual([[String(fresh), at(1).getTime()]])
    expect(await LeadEvent.countDocuments({ 'marketing.estado': 'pendente' })).toBe(0)
  })

  it('dois eventos da empresa para o mesmo fato dividem uma ocorrência, com a versão da época', async () => {
    const first = await seedVersion('venda', null, { fim: at(10) })
    await MarketingEventVersion.create({ companyId, definitionId: first, versao: 2, nome: 'Renomeado', acontecimento: 'venda', referencia: null, ativo: true, inicio: at(10), fim: null, autor: 'a' })
    await seedVersion('venda')
    await event(await seedLead(), 5, { para: 'convertido', venda: sale(100) })
    await runConversionsRoutine()
    const [saved, ...others] = await conversions()
    expect(others).toEqual([])
    expect(saved!.eventos.map((item) => [item.nome, item.versao])).toEqual([['Evento venda', 1], ['Evento venda', 1]])
  })

  it('reabrir cancela e reconverter atualiza a mesma venda, com o valor novo', async () => {
    await seedVersion('venda')
    const leadId = await seedLead({ contactId: await seedContact() })
    await event(leadId, 1, { para: 'convertido', venda: sale(100) })
    await runConversionsRoutine()
    const [before] = await conversions()
    await event(leadId, 2, { tipo: 'reabertura', de: 'convertido', para: 'lead' })
    await runConversionsRoutine()
    expect((await conversions())[0]).toMatchObject({ vigente: false, situacao: 'cancelado', revisao: 2 })
    await event(leadId, 3, { para: 'convertido', venda: sale(250) })
    await runConversionsRoutine()
    const [after, ...others] = await conversions()
    expect(others).toEqual([])
    expect(after).toMatchObject({ _id: before!._id, vigente: true, valor: 250, revisao: 3, situacao: 'simulado' })
    const revisions = await MarketingConversionRevision.find({ conversionId: after!._id }).sort({ numero: 1 }).lean()
    expect(revisions.map((item) => [item.tipo, item.valor])).toEqual([['registro', 100], ['cancelamento', null], ['restauracao', 250]])
    expect(await MarketingConversionAttempt.countDocuments({ conversionId: after!._id })).toBe(2)
  })

  it('converter de verdade com parte dos itens gera uma venda pelo total aceito, na data do aceite', async () => {
    await seedVersion('venda')
    const leadId = await seedLead({ etapa: 'venda_quente', contactId: await seedContact() })
    const quote = await seedQuote(leadId, [800, 450, 600])
    await convert(leadId, quote.itens.slice(0, 2))
    await runConversionsRoutine()
    await runConversionsRoutine(new Date(Date.now() + 5 * MINUTE))
    const stored = (await Quote.findById(quote._id).lean())!
    expect(stored).toMatchObject({ status: 'aceita', total: 1250 })
    const { itens, total } = await listLeadConversions(ctxOf(), String(leadId), { page: 1, limit: 10 })
    expect(total).toBe(1)
    expect(itens[0]).toMatchObject({ acontecimento: 'venda', valor: 1250, moeda: 'BRL', ocorridaEm: stored.aceitaEm!.toISOString(), situacao: 'simulado', revisao: 1 })
  })

  it('cotação editada entre o cálculo e o aceite devolve conflito e desfaz o movimento', async () => {
    await seedVersion('venda')
    const leadId = await seedLead({ etapa: 'venda_quente' })
    const quote = await seedQuote(leadId, [100, 50])
    hooks.beforeTransaction = () => Quote.collection.updateOne({ _id: quote._id }, { $set: { 'itens.0.subtotal': 200, total: 250, itensAlteradosEm: new Date() } })
    await expect(convert(leadId, quote.itens.slice(0, 1))).rejects.toMatchObject({ status: 409, code: 'STALE_QUOTE' })
    expect(await Lead.findById(leadId).lean()).toMatchObject({ etapa: 'venda_quente' })
    expect(await Quote.findById(quote._id).lean()).toMatchObject({ status: 'aberta', total: 250 })
    expect(await LeadEvent.countDocuments({})).toBe(0)
    await convert(leadId, quote.itens.slice(0, 1))
    await runConversionsRoutine()
    expect((await conversions())[0]).toMatchObject({ valor: 200 })
  })

  it('trocar os preços dos itens com total e data iguais também devolve conflito', async () => {
    const leadId = await seedLead({ etapa: 'venda_quente' })
    const quote = await seedQuote(leadId, [100, 200])
    const swapped = { 'itens.0.precoUnitario': 200, 'itens.0.subtotal': 200, 'itens.1.precoUnitario': 100, 'itens.1.subtotal': 100 }
    hooks.beforeTransaction = () => Quote.collection.updateOne({ _id: quote._id }, { $set: swapped })
    await expect(convert(leadId, quote.itens.slice(0, 1))).rejects.toMatchObject({ status: 409, code: 'STALE_QUOTE' })
    expect(await Quote.findById(quote._id).lean()).toMatchObject({ status: 'aberta', total: 300, itensAlteradosEm: null })
    expect(await Lead.findById(leadId).lean()).toMatchObject({ etapa: 'venda_quente' })
  })

  it('cotação antiga com linhas repetidas: trocar uma delas por outro item devolve conflito', async () => {
    const leadId = await seedLead({ etapa: 'venda_quente' })
    const quote = await seedQuote(leadId, [100, 100, 200])
    const { itens } = (await Quote.findById(quote._id).lean())!
    await Quote.collection.updateOne({ _id: quote._id }, { $set: { 'itens.1': itens[0] } } as never)
    const other = { ...itens[0], _id: new Types.ObjectId(), descricao: 'Item C', precoUnitario: 300, subtotal: 300 }
    hooks.beforeTransaction = () => Quote.collection.updateOne({ _id: quote._id }, { $set: { 'itens.1': other, total: 600 } } as never)
    await expect(convert(leadId, quote.itens.slice(0, 1))).rejects.toMatchObject({ status: 409, code: 'STALE_QUOTE' })
    expect(await Quote.findById(quote._id).lean()).toMatchObject({ status: 'aberta', total: 600 })
    await convert(leadId, quote.itens.slice(0, 1))
    expect(await Quote.findById(quote._id).lean()).toMatchObject({ status: 'aceita', total: 100 })
  })

  it('compromisso de outra pessoa não aparece no histórico nem na prévia de quem só vê a própria Agenda', async () => {
    const definitionId = await seedDefinition('compromisso', 'reuniao')
    const leadId = await seedLead()
    const [ana, bruno] = [new Types.ObjectId(), new Types.ObjectId()]
    const seed = (responsavelId: Types.ObjectId, minute: number) => Appointment.collection.insertOne({
      companyId, leadId, tipo: 'reuniao', status: 'agendado', responsavelId, createdAt: at(minute),
      marketing: { ...newMarker(at(minute)), fatos: [{ _id: new Types.ObjectId(), acao: 'agendado', em: at(minute), tipo: 'reuniao', leadId, inicioEm: at(500 + minute) }] },
    } as never)
    await seed(ana, 1)
    await seed(bruno, 2)
    await runConversionsRoutine()
    const [id, page] = [String(leadId), { page: 1, limit: 10 }]
    const own = (user: Types.ObjectId) => ctxOf(companyId, ['agenda.team'], String(user))
    const team = await listLeadConversions(ctxOf(), id, page)
    expect(team.total).toBe(2)
    const mine = await listLeadConversions(own(ana), id, page)
    expect([mine.total, mine.itens.map((item) => item.previstaPara)]).toEqual([1, [at(501).toISOString()]])
    await expect(getLeadConversion(own(ana), id, team.itens[0]!.id)).rejects.toMatchObject({ status: 404 })
    expect((await listLeadConversions(ctxOf(companyId, ['agenda.own', 'agenda.team']), id, page)).total).toBe(0)

    // Só `agenda.team` não abre a Agenda: nem o próprio compromisso aparece aqui.
    const teamOnly = ctxOf(companyId, ['agenda.own'], String(ana))
    expect((await listLeadConversions(teamOnly, id, page)).total).toBe(0)
    await expect(getLeadConversion(teamOnly, id, mine.itens[0]!.id)).rejects.toMatchObject({ status: 404 })
    expect((await simulateLeadConversion(teamOnly, id, String(definitionId))).fato).toBeNull()

    expect((await simulateLeadConversion(own(ana), id, String(definitionId))).fato?.ocorridaEm).toBe(at(1).toISOString())
    expect((await simulateLeadConversion(own(bruno), id, String(definitionId))).fato?.ocorridaEm).toBe(at(2).toISOString())
    expect((await simulateLeadConversion(own(new Types.ObjectId()), id, String(definitionId))).fato).toBeNull()
  })

  it('prévia e rotina concordam quando o evento foi desativado e reativado depois da venda', async () => {
    const definitionId = await seedDefinition('venda')
    const leadId = await seedLead({ etapa: 'convertido', contactId: await seedContact() })
    const quote = await seedQuote(leadId, [100])
    await Quote.collection.updateOne({ _id: quote._id }, { $set: { status: 'aceita', aceitaEm: at(1) } })
    await event(leadId, 1, { para: 'convertido', venda: sale(100) })
    const preview = () => simulateLeadConversion(ctxOf(), String(leadId), String(definitionId))
    expect(await preview()).toMatchObject({ situacao: 'simulado', jaRegistrado: false, anteriorAoEvento: false })
    await MarketingEventVersion.updateOne({ definitionId, versao: 1 }, { $set: { fim: at(2) } })
    const version = { companyId, definitionId, nome: 'Venda', acontecimento: 'venda', referencia: null, autor: 'a' }
    await MarketingEventVersion.create([{ ...version, versao: 2, ativo: false, inicio: at(2), fim: at(3) }, { ...version, versao: 3, ativo: true, inicio: at(3), fim: null }])
    const blocked = { situacao: 'bloqueado', impedimentos: [{ codigo: 'evento_desativado' }] }
    expect(await preview()).toMatchObject({ ...blocked, jaRegistrado: false })
    await runConversionsRoutine()
    expect((await conversions())[0]).toMatchObject({ situacao: 'bloqueado', impedimentos: ['evento_desativado'] })
    expect(await preview()).toMatchObject({ ...blocked, jaRegistrado: true })
  })

  it('compromisso vinculado depois de criado: a prévia usa a data do vínculo, como a rotina', async () => {
    const definitionId = await seedDefinition('compromisso', 'reuniao')
    const clientId = new Types.ObjectId()
    const leadId = await seedLead({ clientId, contactId: await seedContact() })
    const _id = new Types.ObjectId()
    await Appointment.collection.insertOne({ _id, companyId, clientId, leadId: null, tipo: 'reuniao', status: 'agendado', responsavelId: new Types.ObjectId(), data: '2026-10-23', inicio: '14:00', fim: '15:00', inicioEm: at(600), fimEm: at(660), historico: [], createdAt: at(-5) } as never)
    await updateAppointment(ctxOf(), String(_id), { leadId: String(leadId) }, at(5))
    await MarketingEventVersion.updateOne({ definitionId, versao: 1 }, { $set: { fim: at(6) } })
    const version = { companyId, definitionId, nome: 'Demo', acontecimento: 'compromisso', referencia: 'reuniao', autor: 'a' }
    await MarketingEventVersion.create([{ ...version, versao: 2, ativo: false, inicio: at(6), fim: at(7) }, { ...version, versao: 3, ativo: true, inicio: at(7), fim: null }])
    const preview = () => simulateLeadConversion(ctxOf(), String(leadId), String(definitionId))
    const expected = { situacao: 'bloqueado', impedimentos: [{ codigo: 'evento_desativado' }], anteriorAoEvento: false, fato: { ocorridaEm: at(5).toISOString() } }
    expect(await preview()).toMatchObject({ ...expected, jaRegistrado: false })
    await runConversionsRoutine()
    expect((await conversions())[0]).toMatchObject({ situacao: 'bloqueado', impedimentos: ['evento_desativado'], ocorridaEm: at(5) })
    expect(await preview()).toMatchObject({ ...expected, jaRegistrado: true })
  })

  it('eliminar os dados apaga a data do vínculo com a fila já vazia, e a prévia não a refaz', async () => {
    const definitionId = await seedDefinition('compromisso', 'reuniao')
    const clientId = new Types.ObjectId()
    const contactId = await seedContact()
    await Contact.collection.updateOne({ _id: contactId }, { $set: { clientId } })
    const leadId = await seedLead({ clientId, contactId })
    const seed = async (minute: number) => {
      const _id = new Types.ObjectId()
      await Appointment.collection.insertOne({ _id, companyId, clientId, leadId: null, tipo: 'reuniao', status: 'agendado', responsavelId: new Types.ObjectId(), data: '2026-10-23', inicio: '14:00', fim: '15:00', inicioEm: at(600), fimEm: at(660), historico: [], createdAt: at(minute) } as never)
      return String(_id)
    }
    const link = (id: string, target: Types.ObjectId | null, minute: number) => updateAppointment(ctxOf(), id, { leadId: target && String(target) }, at(minute))
    const fact = async () => (await simulateLeadConversion(ctxOf(), String(leadId), String(definitionId))).fato?.ocorridaEm ?? null
    const [older, newer] = [await seed(1), await seed(2)]
    await link(newer, leadId, 5)
    await runConversionsRoutine()
    expect([await conversions(), await fact()]).toMatchObject([[{ situacao: 'simulado' }], at(5).toISOString()])

    expect(await eraseContactMarketing(ctxOf(), String(contactId))).toMatchObject({ conversoes: 1 })
    expect(await fact()).toBeNull()
    expect(await Appointment.findById(newer).lean()).toMatchObject({ status: 'agendado', leadId, marketing: { validoEm: null } })

    // Um vínculo feito depois da eliminação é um fato novo; desfazê-lo não deixa data para trás.
    await link(older, leadId, 7)
    expect(await fact()).toBe(at(7).toISOString())
    await link(older, null, 8)
    expect((await Appointment.findById(older).lean())!.marketing!.validoEm).toBeNull()
    expect(await fact()).toBeNull()
  })

  it('data do vínculo vence pelo prazo da jornada, inclusive reduzido depois: some da prévia e a rotina apaga', async () => {
    const definitionId = await seedDefinition('compromisso', 'reuniao')
    const ago = (days: number) => new Date(Date.now() - days * DAY)
    const seed = async (days: number) => {
      const leadId = await seedLead()
      await Appointment.collection.insertOne({ companyId, leadId, tipo: 'reuniao', status: 'agendado', createdAt: ago(days), marketing: { ...newMarker(ago(days)), estado: 'feito', validoEm: ago(days), fatos: [] } } as never)
      return leadId
    }
    const [old, recent] = [await seed(40), await seed(20)]
    // Compromisso anterior às conversões, ainda mais antigo, do mesmo lead: não pode tomar o lugar do vencido.
    const legacy = (leadId: Types.ObjectId, days: number) => Appointment.collection.insertOne({ companyId, leadId, tipo: 'reuniao', status: 'agendado', createdAt: ago(days) } as never)
    await legacy(old, 60)
    const onlyLegacy = await seedLead()
    await legacy(onlyLegacy, 10)
    const fact = async (leadId: Types.ObjectId) => (await simulateLeadConversion(ctxOf(), String(leadId), String(definitionId))).fato
    expect(await fact(old)).not.toBeNull()
    const prazos = { ...(await getRetentionPolicy()).prazos, retencaoJornada: 30 }
    // Nenhuma ocorrência gravada: a estimativa vem só dos marcos de compromisso.
    expect(await MarketingConversion.countDocuments({})).toBe(0)
    expect((await previewPolicy(0, prazos)).itens).toMatchObject([{ campo: 'retencaoJornada', reducao: true, afetados: 2, vencidos: 1 }])
    await MarketingPolicy.collection.insertOne({ _id: MARKETING_POLICY_ID, versao: 1, prazos, revisoes: [{ versao: 1, prazos, em: ago(1), por: 'a' }], aplicadaVersao: 0 } as never)
    expect([await fact(old), await fact(recent), await fact(onlyLegacy)]).toMatchObject([null, {}, {}])
    // O que já venceu não conta de novo numa segunda redução.
    expect((await previewPolicy(1, { ...prazos, retencaoJornada: 15 })).itens).toMatchObject([{ afetados: 1, vencidos: 1 }])
    await runMarketingRoutine()
    expect((await Appointment.findOne({ leadId: old, marketing: { $exists: true } }).lean())!.marketing!.validoEm).toBeNull()
    expect((await Appointment.findOne({ leadId: recent }).lean())!.marketing!.validoEm).toBeInstanceOf(Date)
    expect(await fact(old)).toBeNull()
  })

  it('a prévia para no primeiro marco válido e não traz o histórico dos compromissos', async () => {
    const definitionId = await seedDefinition('compromisso', 'reuniao')
    const ago = (days: number) => new Date(Date.now() - days * DAY)
    const seed = async (days: number[]) => {
      const leadId = await seedLead()
      await Appointment.collection.insertMany(days.map((value) => ({ companyId, leadId, tipo: 'reuniao', status: 'agendado', createdAt: ago(value), historico: [{ acao: 'criado', em: ago(value) }] })) as never)
      return leadId
    }
    const many = Array.from({ length: 30 }, (_, index) => index + 1)
    const [recent, late, expired] = [await seed(many), await seed([...many.slice(0, 15).map((value) => value + 5000), 3]), await seed(many.map((value) => value + 5000))]
    // Marcos mais novos na ordem, mas vencidos: a leitura passa do primeiro lote até achar o válido.
    await Appointment.collection.updateMany({ leadId: late, createdAt: { $lt: ago(5000) } }, [{ $set: { 'marketing.validoEm': '$createdAt', createdAt: new Date() } }] as never)

    const replies: Array<{ cursor: { id: unknown; firstBatch?: object[]; nextBatch?: object[] } }> = []
    const closed: string[] = []
    const watch = ({ commandName, reply }: { commandName: string; reply: unknown }) => {
      const cursor = (reply as { cursor?: { ns?: string } }).cursor
      if ((commandName === 'find' || commandName === 'getMore') && cursor?.ns?.endsWith(`.${Appointment.collection.collectionName}`)) replies.push(reply as never)
      if (commandName === 'killCursors') closed.push(commandName)
    }
    const read = async (leadId: Types.ObjectId) => {
      replies.length = closed.length = 0
      const { fato } = await simulateLeadConversion(ctxOf(), String(leadId), String(definitionId))
      return { em: fato?.ocorridaEm ?? null, docs: replies.flatMap(({ cursor }) => cursor.firstBatch ?? cursor.nextBatch ?? []), closed: closed.length }
    }
    const client = mongoose.connection.getClient()
    client.on('commandSucceeded', watch)
    try {
      const first = await read(recent)
      expect(first.em!.slice(0, 10)).toBe(ago(1).toISOString().slice(0, 10))
      expect([first.docs.length, first.closed]).toEqual([10, 1])
      expect(first.docs.some((doc) => 'historico' in doc)).toBe(false)
      const second = await read(late)
      expect(second.em!.slice(0, 10)).toBe(ago(3).toISOString().slice(0, 10))
      expect(second.docs).toHaveLength(16)
      expect((await read(expired)).em).toBeNull()
    } finally {
      client.off('commandSucceeded', watch)
    }
  })

  it('primeira cotação: a prévia usa o horário do evento do funil, como a rotina', async () => {
    const definitionId = await seedDefinition('primeira_cotacao')
    const leadId = await seedLead()
    const quote = await seedQuote(leadId, [100])
    await event(leadId, 2, { tipo: 'cotacao', de: null, para: String(quote._id) })
    expect((await simulateLeadConversion(ctxOf(), String(leadId), String(definitionId))).fato).toMatchObject({ ocorridaEm: at(2).toISOString() })
    await runConversionsRoutine()
    expect((await conversions())[0]).toMatchObject({ acontecimento: 'primeira_cotacao', ocorridaEm: at(2) })
  })

  it('parada ao registrar a última falha não perde a conversão: a retomada conclui tudo junto', async () => {
    await seedVersion('venda')
    const leadId = await seedLead({ contactId: await seedContact() })
    await event(leadId, 1, { para: 'convertido', venda: sale(100) })
    const broken = vi.spyOn(MarketingInteraction, 'findOne').mockImplementation(() => { throw new Error('indisponível') })
    const attempt = vi.spyOn(MarketingConversionAttempt, 'create')
    try {
      await runConversionsRoutine()
      await MarketingConversionDelivery.collection.updateMany({}, { $set: { 'marketing.tentativas': 19, 'marketing.proximaEm': at(1) } })
      attempt.mockRejectedValueOnce(new Error('queda') as never)
      await runConversionsRoutine()
      expect(await MarketingConversionDelivery.findOne({}).lean()).toMatchObject({ situacao: 'pendente', marketing: { estado: 'pendente', tentativas: 19 } })
      expect((await conversions())[0]).toMatchObject({ situacao: 'pendente' })
      await MarketingConversionDelivery.collection.updateMany({}, { $set: { 'marketing.reservadaAte': at(1) } })
      await runConversionsRoutine()
    } finally {
      broken.mockRestore()
      attempt.mockRestore()
    }
    expect(await MarketingConversionDelivery.findOne({}).lean()).toMatchObject({ situacao: 'falha', marketing: { estado: 'falha', tentativas: 20 } })
    expect((await conversions())[0]).toMatchObject({ situacao: 'falha' })
    expect((await MarketingConversionAttempt.find({}).sort({ numero: 1 }).lean()).map((item) => [item.numero, item.resultado])).toEqual([[1, 'pendente'], [20, 'falha']])
  })

  it('o pedido entregue ao destino leva consentimento e histórico, e a revalidação percebe a revogação', async () => {
    await seedVersion('venda')
    const contactId = await seedContact()
    const leadId = await seedLead({ contactId })
    await event(leadId, 1, { para: 'convertido', venda: sale(100) })
    await runConversionsRoutine()
    const [conversion] = (await conversions()) as unknown as IMarketingConversion[]
    const delivery = (await MarketingConversionDelivery.findOne({}).lean())!
    const policy = await getRetentionPolicy()
    const context = { availability: { impedimento: null, ativadoEm: at(-60), finalidades: ['atribuicao', 'compartilhamento'] }, policy, now: new Date() }
    const evaluation = await evaluateForDestination(conversion!, (await Lead.findById(leadId).lean()) as ILead, LOCAL_CONNECTOR, context)
    const request = await buildDeliveryRequest(delivery, conversion!, evaluation, LOCAL_CONNECTOR, context)
    expect(request).toMatchObject({
      envelope: { identidade: { ocorrenciaId: String(conversion!._id), revisao: 1 }, valor: { total: 100, moeda: 'BRL' } },
      avaliacao: { elegivel: true, consentimentos: [{ finalidade: 'atribuicao' }, { finalidade: 'compartilhamento' }] },
      execucao: { modo: 'simulacao', historico: [{ modo: 'simulacao', numero: 1, resultado: 'simulado' }] },
    })
    await inTransaction((session) => endAuthorizations({ companyId: String(companyId), contactId, finalidade: 'compartilhamento', ate: new Date(), em: new Date(), por: 'a', policy }, session))
    expect(await request.revalidar()).toMatchObject({ avaliacao: { elegivel: false, impedimentos: ['compartilhamento_ausente'] } })
    await MarketingConversion.updateOne({ _id: conversion!._id }, { $set: { vigente: false } })
    expect(await request.revalidar()).toBeNull()
  })

  it('origem que vence depois do pedido some do envelope revalidado, mesmo sem ser exigida', async () => {
    await seedVersion('venda')
    const contactId = await seedContact()
    const leadId = await seedLead({ contactId })
    const consent = (await MarketingConsent.findOne({ contactId, finalidade: 'atribuicao' }).lean())!
    const interaction = await MarketingInteraction.create({
      companyId, chave: 'message:1', leadId, contactId, canal: 'whatsapp', fonte: 'meta', classificacao: 'anuncio_whatsapp', natureza: 'aquisicao', ocorridaEm: at(0), recebidaEm: at(0), processadaEm: at(0),
      politicaVersao: 0, venceEm: new Date(BASE + 100 * DAY), consentId: consent._id, autorizacao: { manifestadaEm: consent.manifestadaEm, validaAte: consent.validaAte!, politicaVersao: 0 },
    })
    await event(leadId, 1, { para: 'convertido', venda: sale(100) })
    await runConversionsRoutine()
    const [conversion] = (await conversions()) as unknown as IMarketingConversion[]
    const delivery = (await MarketingConversionDelivery.findOne({}).lean())!
    const context = { availability: { impedimento: null, ativadoEm: at(-60), finalidades: ['atribuicao', 'compartilhamento'] }, policy: await getRetentionPolicy(), now: new Date() }
    const evaluation = await evaluateForDestination(conversion!, (await Lead.findById(leadId).lean()) as ILead, LOCAL_CONNECTOR, context)
    const request = await buildDeliveryRequest(delivery, conversion!, evaluation, LOCAL_CONNECTOR, context)
    expect(request.envelope.origem.interacaoId).toBe(String(interaction._id))
    await MarketingInteraction.collection.updateOne({ _id: interaction._id }, { $set: { venceEm: at(0) } })
    expect(await request.revalidar()).toMatchObject({ avaliacao: { elegivel: true }, envelope: { identidade: request.envelope.identidade, origem: { interacaoId: null } } })
  })

  it('transmissão tem resultado e histórico próprios, e a rotina não toca nela', async () => {
    await seedVersion('venda')
    const leadId = await seedLead({ contactId: await seedContact() })
    await event(leadId, 1, { para: 'convertido', venda: sale(100) })
    await runConversionsRoutine()
    const [conversion] = (await conversions()) as unknown as IMarketingConversion[]
    const simulated = (await MarketingConversionDelivery.findOne({}).lean())!
    await MarketingConversionDelivery.create({ ...simulated, _id: new Types.ObjectId(), modo: 'transmissao', situacao: 'pendente', concluidaEm: null, marketing: newMarker(at(1)) })
    await runConversionsRoutine()
    const delivery = (await MarketingConversionDelivery.findOne({ modo: 'transmissao' }).lean())!
    expect(delivery).toMatchObject({ situacao: 'pendente', marketing: { estado: 'pendente', token: null } })

    const connector: DestinationConnector<'transmissao'> = { ...LOCAL_CONNECTOR, modo: 'transmissao', processar: async () => ({ tipo: 'concluido', modo: 'transmissao', situacao: 'aceito', impedimentos: [] }) }
    const policy = await getRetentionPolicy()
    const context = { availability: { impedimento: null, ativadoEm: at(-60), finalidades: ['atribuicao', 'compartilhamento'] }, policy, now: new Date() }
    const evaluation = await evaluateForDestination(conversion!, (await Lead.findById(leadId).lean()) as ILead, connector, context)
    const request = () => buildDeliveryRequest(delivery, conversion!, evaluation, connector, context)
    const outcome = await connector.processar(await request())
    if (outcome.tipo !== 'concluido') throw new Error('esperava uma conclusão')
    await recordAttempt(delivery, outcome.situacao, policy, new Date())
    expect((await request()).execucao).toMatchObject({ modo: 'transmissao', historico: [{ modo: 'simulacao', resultado: 'simulado' }, { modo: 'transmissao', resultado: 'aceito' }] })
  })

  it('dois fatos iguais processados ao mesmo tempo gravam uma venda só', async () => {
    await seedVersion('venda')
    const leadId = await seedLead()
    await event(leadId, 1, { para: 'convertido', venda: sale(100) })
    await event(leadId, 2, { para: 'convertido', venda: sale(100) })
    const claims = await Promise.all([claimNext(LeadEvent, new Date()), claimNext(LeadEvent, new Date())])
    const context = { availability: { impedimento: null, ativadoEm: at(-60), finalidades: [] }, policy: await getRetentionPolicy(), now: new Date() }
    await Promise.allSettled(claims.map((claim) => processLeadEvent(claim!.item, claim!.token, context)))
    await runConversionsRoutine(new Date(Date.now() + 5 * MINUTE))
    expect(await conversions()).toHaveLength(1)
    expect(await MarketingConversionRevision.countDocuments({})).toBe(1)
  })

  it('quem perde a reserva não grava; o item é retomado depois que ela vence', async () => {
    await seedVersion('venda')
    await event(await seedLead(), 1, { para: 'convertido', venda: sale(100) })
    const lost = (await claimNext(LeadEvent, new Date()))!
    expect(await claimNext(LeadEvent, new Date())).toBeNull()
    await LeadEvent.collection.updateOne({ _id: lost.item._id }, { $set: { 'marketing.reservadaAte': at(0) } })
    await runConversionsRoutine()
    expect(await conversions()).toHaveLength(1)
    const context = { availability: { impedimento: null, ativadoEm: at(-60), finalidades: [] }, policy: await getRetentionPolicy(), now: new Date() }
    await expect(processLeadEvent(lost.item, lost.token, context)).rejects.toBeInstanceOf(LostReservation)
  })

  it('compromisso: reagendar mantém a ocorrência, trocar o tipo ou cancelar corrige, sem mexer na auditoria do registro', async () => {
    await seedVersion('compromisso', 'reuniao')
    const leadId = await seedLead()
    const _id = new Types.ObjectId()
    const fact = (acao: string, minute: number, tipo = 'reuniao', hours = 24) => ({ _id: new Types.ObjectId(), acao, em: at(minute), tipo, leadId, inicioEm: at(hours * 60) })
    await Appointment.collection.insertOne({ _id, companyId, leadId, tipo: 'reuniao', status: 'agendado', updatedAt: at(1), updatedBy: 'pessoa', marketing: { ...newMarker(at(1)), fatos: [fact('agendado', 1), fact('reagendado', 2, 'reuniao', 48)] } } as never)
    await runConversionsRoutine()
    expect(await conversions()).toMatchObject([{ vigente: true, revisao: 1, ocorridaEm: at(1), previstaPara: at(48 * 60) }])
    const stored = await Appointment.collection.findOne({ _id })
    expect(stored).toMatchObject({ updatedAt: at(1), updatedBy: 'pessoa', marketing: { estado: 'feito', fatos: [] } })

    const push = (...facts: object[]) => Appointment.collection.updateOne({ _id }, { $set: { 'marketing.estado': 'pendente', 'marketing.fatos': facts } })
    await push(fact('alterado', 3, 'ligacao'))
    await runConversionsRoutine()
    expect(await conversions()).toMatchObject([{ vigente: false, revisao: 2 }])
    await push(fact('alterado', 4), fact('cancelado', 5))
    await runConversionsRoutine()
    expect(await conversions()).toMatchObject([{ vigente: false, situacao: 'cancelado', revisao: 4 }])
  })

  it('mescla: marcos iguais viram um, os diferentes passam ao sobrevivente', async () => {
    await seedVersion('venda')
    await seedVersion('entrada_coluna', 'qualificado')
    const [from, to] = [await seedLead(), await seedLead()]
    await event(from, 1, { para: 'convertido', venda: sale(100) })
    await event(to, 2, { para: 'convertido', venda: sale(200) })
    await event(from, 3, {})
    await runConversionsRoutine()
    expect(await conversions()).toHaveLength(3)
    await inTransaction((session) => mergeConversions(String(companyId), from, to, session))
    const saved = await conversions({ leadId: to })
    expect(saved).toHaveLength(3)
    expect(saved.filter((item) => item.vigente).map((item) => [item.identidade, item.valor])).toEqual([[`venda:${String(to)}`, 100], [`coluna:${String(to)}:qualificado`, null]])
    expect((await listLeadConversions(ctxOf(), String(to), { page: 1, limit: 10 })).total).toBe(2)
  })

  it('revogar bloqueia e desliga a origem; eliminar apaga tudo, e nada pendente recria', async () => {
    await seedVersion('venda')
    await seedVersion('entrada_coluna', 'qualificado')
    const contactId = await seedContact()
    const leadId = await seedLead({ contactId })
    await event(leadId, 1, { para: 'convertido', venda: sale(100) })
    await runConversionsRoutine()
    expect((await conversions())[0]).toMatchObject({ situacao: 'simulado', autorizacoes: [{}, {}] })
    const policy = await getRetentionPolicy()
    await inTransaction((session) => endAuthorizations({ companyId: String(companyId), contactId, finalidade: 'atribuicao', ate: new Date(), em: new Date(), por: 'a', policy }, session))
    expect((await conversions())[0]).toMatchObject({ situacao: 'bloqueado', impedimentos: ['autorizacao_encerrada'], contactId: null })

    await event(leadId, 5, {})
    expect(await eraseContactMarketing(ctxOf(), String(contactId))).toMatchObject({ conversoes: 1 })
    await runConversionsRoutine(new Date(Date.now() + 5 * MINUTE))
    for (const model of [MarketingConversion, MarketingConversionRevision, MarketingConversionDelivery, MarketingConversionAttempt]) expect(await model.countDocuments({})).toBe(0)
  })

  it('eliminar alcança o compromisso já desvinculado e preserva o fato do lead de outro contato', async () => {
    await seedVersion('compromisso', 'reuniao')
    const contactId = await seedContact()
    const absorbed = new Types.ObjectId()
    const [mine, other] = [await seedLead({ contactId, leadsAbsorvidos: [absorbed] }), await seedLead({ contactId: await seedContact() })]
    const fact = (acao: string, minute: number, leadId: Types.ObjectId | null) => ({ _id: new Types.ObjectId(), acao, em: at(minute), tipo: 'reuniao', leadId, inicioEm: at(600) })
    const seed = (leadId: Types.ObjectId | null, ...fatos: object[]) => Appointment.collection.insertOne({ companyId, leadId, tipo: 'reuniao', status: 'agendado', marketing: { ...newMarker(at(1)), fatos } } as never)
    await seed(null, fact('agendado', 1, mine), fact('alterado', 2, null))
    await seed(null, fact('agendado', 1, absorbed))
    await seed(other, fact('agendado', 1, mine), fact('alterado', 3, other))
    await eraseContactMarketing(ctxOf(), String(contactId))
    await runConversionsRoutine(new Date(Date.now() + 5 * MINUTE))
    expect((await conversions()).map((item) => [String(item.leadId), item.ocorridaEm.getTime()])).toEqual([[String(other), at(3).getTime()]])
    expect(await MarketingConversionRevision.countDocuments({})).toBe(1)
    expect(await Appointment.countDocuments({ 'marketing.estado': 'pendente' })).toBe(0)
  })

  it('fatos do compromisso seguem a ordem das gravações, mesmo com relógios trocados', async () => {
    await seedVersion('compromisso', 'reuniao')
    const leadId = await seedLead()
    const fact = (acao: string, minute: number) => ({ _id: new Types.ObjectId(), acao, em: at(minute), tipo: 'reuniao', leadId, inicioEm: at(600) })
    await Appointment.collection.insertOne({ companyId, leadId, tipo: 'reuniao', status: 'cancelado', marketing: { ...newMarker(at(1)), fatos: [fact('alterado', 3), fact('cancelado', 2)] } } as never)
    await runConversionsRoutine()
    expect(await conversions()).toMatchObject([{ vigente: false, situacao: 'cancelado' }])
  })

  it('evento desativado antes da avaliação bloqueia o que estava pendente', async () => {
    const definitionId = await seedVersion('venda', null, { fim: at(5) })
    await MarketingEventVersion.create({ companyId, definitionId, versao: 2, nome: 'Venda', acontecimento: 'venda', referencia: null, ativo: false, inicio: at(5), fim: null, autor: 'a' })
    await event(await seedLead({ contactId: await seedContact() }), 1, { para: 'convertido', venda: sale(100) })
    await runConversionsRoutine()
    expect((await conversions())[0]).toMatchObject({ situacao: 'bloqueado', impedimentos: ['evento_desativado'] })
  })

  it('prazo vencido: some da consulta na hora e a rotina apaga', async () => {
    await seedVersion('venda')
    const leadId = await seedLead()
    await event(leadId, 1, { para: 'convertido', venda: sale(100) })
    await runConversionsRoutine()
    await MarketingConversion.collection.updateMany({}, { $set: { venceEm: at(0) } })
    expect((await listLeadConversions(ctxOf(), String(leadId), { page: 1, limit: 10 })).itens).toEqual([])
    await runMarketingRoutine()
    expect(await MarketingConversion.countDocuments({})).toBe(0)
    expect(await MarketingConversionRevision.countDocuments({})).toBe(0)
  })

  it('consulta: valor só para quem vê cotações, e outra empresa não alcança o lead nem a conversão', async () => {
    const definitionId = await seedVersion('venda')
    const leadId = await seedLead({ etapa: 'convertido' })
    await event(leadId, 1, { para: 'convertido', venda: sale(100) })
    await runConversionsRoutine()
    const page = { page: 1, limit: 10 }
    const [item] = (await listLeadConversions(ctxOf(), String(leadId), page)).itens
    expect(item).toMatchObject({ valor: 100, moeda: 'BRL', situacao: 'bloqueado', impedimentos: [{ codigo: 'contato_nao_identificado' }] })
    const [hidden] = (await listLeadConversions(ctxOf(companyId, ['quotes.view']), String(leadId), page)).itens
    expect(hidden).not.toHaveProperty('valor')
    expect((await getLeadConversion(ctxOf(companyId, ['quotes.view']), String(leadId), item!.id)).revisoes[0]).not.toHaveProperty('valor')
    const other = ctxOf(new Types.ObjectId())
    await expect(listLeadConversions(other, String(leadId), page)).rejects.toMatchObject({ status: 404 })
    await expect(getLeadConversion(ctxOf(), String(await seedLead()), item!.id)).rejects.toMatchObject({ status: 404 })
    await expect(simulateLeadConversion(ctxOf(), String(leadId), String(definitionId))).rejects.toMatchObject({ status: 404 })
  })
})
