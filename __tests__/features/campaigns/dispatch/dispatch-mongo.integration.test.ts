import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import mongoose, { Types } from 'mongoose'

/**
 * Motor de disparo contra um MongoDB REAL (o mock em memória não reproduz todas as recusas do
 * servidor, como `$set` em `envio.*` dentro de `envio: null`). Só roda com `MONGODB_TEST_URI`
 * (ex.: `mongodb://user:senha@127.0.0.1:27017/?authSource=admin&directConnection=true`); usa um
 * banco descartável com nome exclusivo e apaga-o ao final. No CI, sem a variável, fica pulado.
 */

const URI = process.env.MONGODB_TEST_URI
const NOW = new Date('2026-11-18T15:00:00Z')

const mocks = vi.hoisted(() => ({ sendOutbound: vi.fn(), number: null as Record<string, unknown> | null }))

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/logger', () => ({ loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }), logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: vi.fn() }))
vi.mock('@/lib/pusher/channels', () => ({ publishCompanyEvent: vi.fn() }))
vi.mock('@/features/whatsapp/numbers/credentials', async () => (await import('../../../helpers/whatsapp-numbers')).numberCredentialsMock(() => mocks.number as never))
vi.mock('@/features/whatsapp/idempotency/send-attempts', () => ({ templateRecipientsLast24h: vi.fn(async () => 0) }))
vi.mock('@/features/whatsapp/templates/template-service', () => ({ findApprovedCompanyTemplate: vi.fn(async () => ({ dto: { templateId: 't1' }, number: {} })) }))
vi.mock('@/features/whatsapp/outbound', () => ({ sendOutbound: mocks.sendOutbound }))
vi.mock('@/features/campaigns/services/dispatch-data', () => ({
  channelUserIdOf: (celular: string) => `55${celular}`,
  loadRecipientContexts: vi.fn(async (_c: string, recipients: unknown[]) => recipients.map((recipient) => ({ recipient, celular: '41999990000', data: {} }))),
}))
vi.mock('@/features/campaigns/dispatch/message-builder', () => ({
  buildCampaignBase: vi.fn(async () => ({ texto: 'Olá' })),
  instructionFor: () => ({ type: 'template', templateName: 'promo', parameters: {} }),
  renderFor: () => 'Olá',
}))
vi.mock('@/features/campaigns/dispatch/recipient-sent', () => ({ applyRecipientSent: vi.fn() }))
vi.mock('@/features/campaigns/services/campaign-goal-timing', () => ({ replanFromNow: vi.fn() }))
vi.mock('@/features/campaigns/services/campaign-change-discard', () => ({ discardPendingChange: vi.fn() }))

import { Campaign } from '@/lib/db/models/Campaign'
import { CampaignRecipient } from '@/lib/db/models/CampaignRecipient'
import { runCampaignDispatchTick } from '@/features/campaigns/dispatch/engine'
import { cancelPendingRecipients } from '@/features/campaigns/dispatch/actions'
import { failPendingCampaignsOfNumber } from '@/features/campaigns/dispatch/number-removed'
import { backfillRecipientSendState } from '@/lib/db/migrations/campaign-recipient-send-state'

const companyId = new Types.ObjectId()
let campaignId: Types.ObjectId

async function seed() {
  await Campaign.collection.deleteMany({})
  await CampaignRecipient.collection.deleteMany({})
  const [campaign] = await Campaign.collection.insertMany([
    {
      companyId, codigo: 'CMP-1', nome: 'Teste', status: 'agendada', template: { templateId: 't1', nome: 'promo', idioma: 'pt_BR' },
      agenda: { inicio: new Date('2026-11-18T12:00:00Z'), janela: { de: '08:30', ate: '17:30' }, porMinuto: 20 }, disparo: {},
    },
  ]).then((r) => Object.values(r.insertedIds).map((id) => ({ _id: id })))
  campaignId = campaign!._id as Types.ObjectId
  // Caminho do `freezeRecipients` (model.insertMany, sem `envio`) …
  await CampaignRecipient.insertMany([{ companyId, campaignId, clientId: new Types.ObjectId(), contactId: new Types.ObjectId(), status: 'pendente' }])
  // … e destinatário legado, gravado antes do motor com `envio: null`.
  await CampaignRecipient.collection.insertOne({ companyId, campaignId, clientId: new Types.ObjectId(), contactId: new Types.ObjectId(), status: 'pendente', envio: null })
}

describe.skipIf(!URI)('motor de disparo no MongoDB real', () => {
  beforeAll(async () => {
    await mongoose.connect(URI!, { dbName: `zc4_dispatch_${Date.now()}_${process.pid}` })
  })
  afterAll(async () => {
    if (mongoose.connection.readyState === 1) await mongoose.connection.dropDatabase()
    await mongoose.disconnect()
  })
  beforeEach(async () => {
    vi.clearAllMocks()
    mocks.number = { id: String(new Types.ObjectId()), companyId: String(companyId), wabaId: 'w1', phoneNumberId: 'p1' }
    let n = 0
    mocks.sendOutbound.mockImplementation(async () => ({ status: 'sent', providerMessageId: `wamid.${++n}` }))
    await seed()
  })

  it('destinatário novo nasce com o estado do envio; o legado com envio:null é preenchido pela migração', async () => {
    const fresh = await CampaignRecipient.findOne({ envio: { $ne: null } }).lean()
    expect(fresh?.envio).toMatchObject({ tentativas: 0, seq: 0, reservadoAte: null })
    expect(await backfillRecipientSendState()).toBe(1)
    expect(await CampaignRecipient.countDocuments({ envio: null })).toBe(0)
  })

  it('o ciclo reserva e envia os dois (inclusive o legado com envio:null) e conclui', async () => {
    const result = await runCampaignDispatchTick({ budgetMs: 60_000, now: () => NOW, owner: 'teste' })
    expect(result).toEqual({ campanhas: 1, enviados: 2, falhas: 0 })
    expect(await CampaignRecipient.countDocuments({ status: 'enviado', 'envio.chave': { $type: 'string' } })).toBe(2)
    expect((await Campaign.findById(campaignId).lean())?.status).toBe('concluida')
  })

  it('abortar cancela os pendentes e remover o número falha os pendentes, sem erro do Mongo', async () => {
    expect(await cancelPendingRecipients(String(companyId), { _id: campaignId, companyId } as never)).toBe(2)
    await seed()
    // Campanha gravada sem número (antes dos vários números, ZC-37): `null` casa com o campo ausente no Mongo.
    expect(await failPendingCampaignsOfNumber(String(companyId), null, 'removido', NOW)).toBe(1)
    expect(await CampaignRecipient.countDocuments({ status: 'falha', 'falha.code': 'WHATSAPP_NOT_CONFIGURED' })).toBe(2)
    expect((await Campaign.findById(campaignId).lean())?.status).toBe('concluida')
  })
})
