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
import { MarketingEventVersion } from '@/lib/db/models/MarketingEventVersion'
import { MarketingSettings } from '@/lib/db/models/MarketingSettings'
import { conversionIndexPlan, marketingConversionsMigration } from '@/lib/db/migrations/marketing-conversions'
import { inTransaction } from '@/lib/db/transaction'
import type { CompanyContext } from '@/lib/auth/context'
import { createLead } from '@/features/funnel/services/lead-creation-service'
import { recordLeadEvent, type LeadEventInput } from '@/features/funnel/services/lead-access'
import { newMarker } from '@/features/marketing/conversions/marker'
import { runConversionsRoutine } from '@/features/marketing/conversions/services/conversion-processor'
import { getLeadConversion, listLeadConversions } from '@/features/marketing/conversions/services/conversion-query'
import { simulateLeadConversion } from '@/features/marketing/conversions/services/conversion-preview'
import { processLeadEvent } from '@/features/marketing/conversions/services/lead-facts'
import { mergeConversions } from '@/features/marketing/conversions/services/occurrence-merge'
import { claimNext, LostReservation } from '@/features/marketing/conversions/services/queue'
import { endAuthorizations } from '@/features/marketing/services/consent-service'
import { getRetentionPolicy } from '@/features/marketing/services/policy-service'
import { eraseContactMarketing } from '@/features/marketing/services/privacy-service'
import { runMarketingRoutine } from '@/features/marketing/services/retention-service'

const companyId = new Types.ObjectId()
const ctxOf = (company = companyId, denied: string[] = []) =>
  ({ companyId: String(company), auth: { userId: String(new Types.ObjectId()), authId: 'a' }, can: (key: string) => !denied.includes(key), scopedFilter: async () => ({ companyId: company }) }) as unknown as CompanyContext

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
    await mongoose.connect(URI!, { dbName: `zc95_conversoes_${Date.now()}_${process.pid}`, autoIndex: false })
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
