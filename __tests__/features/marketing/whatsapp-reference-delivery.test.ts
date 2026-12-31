import { createHmac } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Types } from 'mongoose'
import { NextRequest } from 'next/server'

/**
 * Referência do WhatsApp (ZC-97) de ponta a ponta: emissão pela rota pública e chegada pelos webhooks reais da Meta e do
 * WhatsApp Web, até a jornada gravada. Dublês só nas fronteiras: banco em memória, eventos, plano, agente e carteira.
 */
const mocks = vi.hoisted(() => ({ companyId: '', tasks: [] as Array<() => Promise<unknown>>, publish: vi.fn(async (_input: unknown) => undefined) }))
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/db/transaction', async () => ({ inTransaction: (await import('../../helpers/mongoose-memory')).memoryTransaction }))
vi.mock('@/lib/logger', () => {
  const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() }
  return { logApiError: vi.fn(), loggerFor: () => logger, logger }
})
vi.mock('@/lib/audit/record', () => ({ recordAudit: vi.fn() }))
vi.mock('@/lib/after-response', () => ({ runAfterResponse: (_label: string, task: () => Promise<unknown>) => void mocks.tasks.push(task) }))
vi.mock('@/lib/pusher/channels', async (original) => ({ ...(await original<object>()), publishCompanyEvent: mocks.publish, publishToChannels: vi.fn() }))
vi.mock('@/lib/auth/server', async (original) => ({ ...(await original<object>()), findActiveCompanyBySlug: async (slug: string) => (slug === 'acme' ? { id: mocks.companyId, slug } : null) }))
vi.mock('@/features/marketing/services/settings-service', async (original) => ({ ...(await original<object>()), marketingPlanAvailability: async () => ({ available: true, reason: null }), isCollectionEnabled: async () => true }))
vi.mock('@/features/funnel/services/funnel-board-service', async () => (await import('../../helpers/funnel-board')).funnelBoardServiceMock())
vi.mock('@/features/sales-agent/services/turn-service', () => ({ handleInboundForAgent: vi.fn(async () => 'ignorada') }))
vi.mock('@/features/conversations/services/conversation-assignment', () => ({ evaluateConversationOwner: vi.fn() }))

import { encryptSecret } from '@/lib/crypto/secretBox'
import { Client } from '@/lib/db/models/Client'
import { Company } from '@/lib/db/models/Company'
import { Contact } from '@/lib/db/models/Contact'
import { Conversation } from '@/lib/db/models/Conversation'
import { Lead } from '@/lib/db/models/Lead'
import { MarketingConsent } from '@/lib/db/models/MarketingConsent'
import { MarketingForm } from '@/lib/db/models/MarketingForm'
import { MarketingInteraction } from '@/lib/db/models/MarketingInteraction'
import { MarketingSettings } from '@/lib/db/models/MarketingSettings'
import { MarketingSite } from '@/lib/db/models/MarketingSite'
import { MarketingSubmission } from '@/lib/db/models/MarketingSubmission'
import { MarketingTransfer } from '@/lib/db/models/MarketingTransfer'
import { MarketingWebManifestation } from '@/lib/db/models/MarketingWebManifestation'
import { MarketingWhatsAppButton } from '@/lib/db/models/MarketingWhatsAppButton'
import { MarketingWhatsAppReference } from '@/lib/db/models/MarketingWhatsAppReference'
import { Message } from '@/lib/db/models/Message'
import { WhatsAppNumber } from '@/lib/db/models/WhatsAppNumber'
import { WhatsAppWebInstance, WhatsAppWebSeenEvent } from '@/lib/db/models/WhatsAppWebInstance'
import { invalidateAppSecretIndex } from '@/features/whatsapp/meta/app-secret-index'
import { GET as getConfig } from '@/app/api/entrada/v1/[slug]/marketing/sites/[siteId]/config/route'
import { POST as postConsent } from '@/app/api/entrada/v1/[slug]/marketing/sites/[siteId]/consentimento/route'
import { POST as postRevoke } from '@/app/api/entrada/v1/[slug]/marketing/sites/[siteId]/consentimento/revogar/route'
import { POST as postCapture } from '@/app/api/entrada/v1/[slug]/marketing/sites/[siteId]/formularios/[formId]/captura/route'
import { POST as postTransfer } from '@/app/api/entrada/v1/[slug]/marketing/sites/[siteId]/transferencia/route'
import { POST as postRedeem } from '@/app/api/entrada/v1/[slug]/marketing/sites/[siteId]/transferencia/resgatar/route'
import { POST as postReference } from '@/app/api/entrada/v1/[slug]/marketing/sites/[siteId]/whatsapp/referencias/route'
import { POST as postMeta } from '@/app/api/webhooks/meta/route'
import { POST as postWeb } from '@/app/api/webhooks/whatsapp-web/[instanceId]/route'
import { failNext, installMongooseMemory, rows, seed } from '../../helpers/mongoose-memory'

const SITE = 'https://www.acme.com.br'
const SHOP = 'https://loja.acme.com.br'
const PHONE_A = '5545999887766'
const PHONE_B = '5545988776655'
const CUSTOMER = '5541999999999'
const companyId = new Types.ObjectId()
const siteId = new Types.ObjectId()
const metaId = new Types.ObjectId()
const webId = new Types.ObjectId()
const DAY = 86_400_000

type Handler = (req: NextRequest, context: { params: Promise<never> }) => Promise<Response>
async function call(handler: unknown, body?: unknown, origin = SITE) {
  const req = new NextRequest('https://crm.test/api/entrada', { method: body === undefined ? 'GET' : 'POST', headers: { origin }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) })
  const response = await (handler as Handler)(req, { params: Promise.resolve({ slug: 'acme', siteId: 'site-publico' } as never) })
  return { status: response.status, body: await response.json() }
}
const session = async (origin = SITE) => (await call(getConfig, undefined, origin)).body.data.sessao as string
const consent = async (origin = SITE, extra: Record<string, unknown> = {}) =>
  (await call(postConsent, { sessao: await session(origin), atribuicao: true, textos: { atribuicao: 1, compartilhamento: 1 }, referencia: 'cmp-1', ...extra }, origin)).body.data.comprovante as string
const visit = (id = 'visita-01', em = Date.now() + 1) => ({ id, em: new Date(em).toISOString(), pagina: '/oferta', utm: { source: 'google', medium: 'cpc', campaign: 'verao' }, cliques: { gclid: 'clique-secreto' } })
async function issue(options: { botao?: string; origin?: string; comprovante?: string; outros?: string[]; solicitacao?: string; visitas?: Array<ReturnType<typeof visit>> } = {}) {
  const { botao = 'meta', origin = SITE, outros = [], solicitacao = 'a'.repeat(20) } = options
  const comprovante = options.comprovante ?? (await consent(origin))
  const response = await call(postReference, { sessao: await session(origin), botao, solicitacao, atribuicao: { comprovante, visitas: options.visitas ?? [visit()] }, outrosComprovantes: outros }, origin)
  return { status: response.status, codigo: (response.body.data?.referencia ?? null) as string | null, comprovante }
}

async function drain() {
  while (mocks.tasks.length) await mocks.tasks.shift()!()
}
const textWith = (codigo: string | null) => `Quero um orçamento\n\nRef: ZT-${codigo}`
async function arriveMeta(text: string, options: { id?: string; referral?: Record<string, string> } = {}) {
  const message = { from: CUSTOMER, id: options.id ?? 'wamid.1', timestamp: String(Math.floor(Date.now() / 1000)), type: 'text', text: { body: text }, ...(options.referral ? { referral: options.referral } : {}) }
  const value = { messaging_product: 'whatsapp', metadata: { display_phone_number: PHONE_A, phone_number_id: 'PN1' }, contacts: [{ profile: { name: 'Ana' }, wa_id: CUSTOMER }], messages: [message] }
  const body = JSON.stringify({ object: 'whatsapp_business_account', entry: [{ id: 'W1', changes: [{ field: 'messages', value }] }] })
  const signature = `sha256=${createHmac('sha256', 'app-secret').update(body).digest('hex')}`
  const response = await postMeta(new NextRequest('https://crm.test/api/webhooks/meta', { method: 'POST', body, headers: { 'x-hub-signature-256': signature } }))
  expect(response.status).toBe(200)
  await drain()
}
async function arriveWeb(text: string, options: { id?: string; sender?: string } = {}) {
  const data = { key: { id: options.id ?? 'WEB1', remoteJid: `${CUSTOMER}@s.whatsapp.net`, fromMe: false }, message: { conversation: text }, messageTimestamp: Math.floor(Date.now() / 1000), pushName: 'Ana' }
  const body = JSON.stringify({ event: 'messages.upsert', instance: 'zt_x', data, ...(options.sender ? { sender: options.sender.includes('@') ? options.sender : `${options.sender}@s.whatsapp.net` } : {}) })
  const response = await postWeb(new NextRequest('https://crm.test/api/webhooks/whatsapp-web/x', { method: 'POST', body, headers: { 'x-zaturno-webhook-secret': 'segredo-web' } }), { params: Promise.resolve({ instanceId: String(webId) }) })
  expect(response.status).toBe(200)
  await drain()
}
const interactions = () => rows(MarketingInteraction)
const button = (identificador: string) => rows(MarketingWhatsAppButton).find((item) => item.identificador === identificador)!
const reference = () => rows(MarketingWhatsAppReference)[0]!
const instance = () => rows(WhatsAppWebInstance)[0]!
const contact = (extra: Record<string, unknown> = {}) => seed(Contact, { companyId, nome: 'Ana', celular: CUSTOMER, clientId: null, optOutEm: null, ...extra })

beforeEach(() => {
  vi.stubEnv('INTEGRATIONS_ENCRYPTION_KEY', Buffer.alloc(32, 7).toString('base64'))
  installMongooseMemory()
  invalidateAppSecretIndex()
  mocks.companyId = String(companyId)
  mocks.tasks.length = 0
  mocks.publish.mockClear()
  const now = new Date()
  const texto = (finalidade: string) => ({ versao: 1, finalidade, texto: 'Autoriza?', criadoEm: now, criadoPor: 'a' })
  seed(Company, { _id: companyId, slug: 'acme', ativa: true })
  seed(MarketingSettings, { companyId, ativo: true, ativadoEm: now, finalidades: ['atribuicao', 'compartilhamento'], textos: [texto('atribuicao'), texto('compartilhamento')], versao: 1 })
  seed(MarketingSite, { _id: siteId, companyId, publicId: 'site-publico', nome: 'Site', origens: [SITE, SHOP], ativo: true, detectadoEm: now, ultimaComunicacaoEm: now })
  seed(WhatsAppNumber, { _id: metaId, companyId, wabaId: 'W1', phoneNumberId: 'PN1', displayPhoneNumber: `+${PHONE_A}`, ativo: true, appSecret: encryptSecret('app-secret'), accessToken: encryptSecret('token'), confirmacaoLeitura: 'nao_enviar' })
  seed(WhatsAppWebInstance, { _id: webId, companyId, rotulo: 'Web', evolutionName: 'zt_x', state: 'open', ativo: true, removidaEm: null, criaLeads: true, numero: PHONE_A, webhookSecret: encryptSecret('segredo-web'), confirmacaoLeitura: 'nao_enviar' })
  for (const [identificador, whatsappNumberId] of [['meta', metaId], ['web', webId]] as const) {
    seed(MarketingWhatsAppButton, { companyId, siteId, identificador, nome: identificador, seletor: '', whatsappNumberId, mensagem: 'Olá', ativo: true, versao: 1, configuradoEm: now, detectadoEm: null, emitidas: 0, vinculadas: 0 })
  }
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
})

describe('chegada pelo WhatsApp Web', () => {
  it('cria a oportunidade com a campanha do site; a reentrega não repete nada', async () => {
    const { codigo } = await issue({ botao: 'web' })
    await arriveWeb(textWith(codigo), { sender: PHONE_A })
    const [lead] = rows(Lead)
    expect(interactions()).toEqual([expect.objectContaining({ canal: 'whatsapp_site', classificacao: 'campanha_site', natureza: 'aquisicao', leadId: lead!._id })])
    expect(lead!.origemMarketing).toMatchObject({ aquisicao: { classificacao: 'campanha_site' } })
    expect(rows(Message)).toEqual([expect.objectContaining({ conteudo: { texto: 'Quero um orçamento' }, encaminhamento: 'feito', marketing: expect.objectContaining({ estado: 'feito', referencia: null }) })])
    expect(JSON.stringify([rows(Message), rows(Conversation)])).not.toContain(codigo)
    // A marca de "visto" some e o evento volta: a mensagem gravada segura a repetição.
    rows(WhatsAppWebSeenEvent).length = 0
    await arriveWeb(textWith(codigo), { sender: PHONE_A })
    expect([rows(Message).length, rows(Lead).length, interactions().length, button('web').vinculadas]).toEqual([1, 1, 1, 1])
  })

  it('instância sem criação de leads: a conversa entra e a referência fica intacta', async () => {
    const { codigo } = await issue({ botao: 'web' })
    instance().criaLeads = false
    await arriveWeb(textWith(codigo), { sender: PHONE_A })
    expect(rows(Message)[0]).toMatchObject({ conteudo: { texto: 'Quero um orçamento' }, encaminhamento: 'feito' })
    expect([rows(Conversation).length, rows(Lead).length, interactions().length, reference().estado]).toEqual([1, 0, 0, 'pendente'])
  })

  // O cadastro ainda mostra o telefone da emissão nos três casos: ele só muda quando a atualização da conexão chega.
  it.each([['de outro telefone', PHONE_B], ['sem informar o telefone', undefined], ['com identificador que não é telefone', '123456@lid']])('evento %s não usa a referência; o do telefone da emissão usa', async (_caso, sender) => {
    const { codigo } = await issue({ botao: 'web' })
    expect(instance().numero).toBe(PHONE_A)
    await arriveWeb(textWith(codigo), { sender })
    expect(rows(Message)[0]).toMatchObject({ conteudo: { texto: 'Quero um orçamento' }, encaminhamento: 'feito' })
    expect([interactions().length, reference().estado]).toEqual([0, 'pendente'])
    // O mesmo celular, sem o nono dígito.
    await arriveWeb(textWith(codigo), { id: 'WEB2', sender: '554599887766' })
    expect([interactions().length, reference().estado]).toEqual([1, 'usada'])
  })
})

describe('chegada pela Meta', () => {
  it('anúncio de WhatsApp e referência na mesma mensagem: o anúncio é a aquisição e a visita é posterior', async () => {
    const { _id: contactId } = contact()
    const em = new Date(Date.now() - 3_600_000)
    seed(MarketingConsent, { companyId, contactId, finalidade: 'atribuicao', estado: 'autorizada', fonte: 'whatsapp', textoVersao: 1, evidenciaRef: 'conversa', manifestadaEm: em, registradaEm: em, validaAte: new Date(Date.now() + 30 * DAY), politicaVersao: 0, conflitoEm: null, usos: 0 })
    const { codigo } = await issue()
    const referral = { source_type: 'ad', source_id: '120', ctwa_clid: 'clique-do-anuncio', headline: 'Oferta' }
    await arriveMeta(textWith(codigo), { referral })
    const natures = () => Object.fromEntries(interactions().map((item) => [item.classificacao, item.natureza]))
    expect(natures()).toEqual({ anuncio_whatsapp: 'aquisicao', campanha_site: 'posterior' })
    expect(rows(Lead)[0]!.origemMarketing).toMatchObject({ aquisicao: { classificacao: 'anuncio_whatsapp' } })
    expect(rows(Message)[0]).toMatchObject({ conteudo: { texto: 'Quero um orçamento' }, encaminhamento: 'feito' })
    await arriveMeta(textWith(codigo), { referral })
    expect([rows(Message).length, rows(Lead).length, interactions().length, button('meta').vinculadas]).toEqual([1, 1, 2, 1])
  })

  it.each([
    ['o cliente', { optOut: { em: new Date(), motivo: 'descadastro' } }, null],
    ['o contato', { optOut: null }, new Date()],
  ])('com %s descadastrado, a oportunidade aberta recebe a conversa, sem a origem', async (_caso, cliente, optOutEm) => {
    const { _id: clientId } = seed(Client, { companyId, nome: 'Acme', filialId: null, vendedorId: null, ...cliente })
    contact({ clientId, optOutEm })
    const { _id: leadId } = seed(Lead, { companyId, clientId, contactId: null, filialId: null, etapa: 'lead', emAndamento: true, respondeuEm: new Date(), leadsAbsorvidos: [] })
    const { codigo } = await issue()
    await arriveMeta(textWith(codigo))
    expect(rows(Message)[0]).toMatchObject({ encaminhamento: 'feito', marketing: { estado: 'feito', leadId } })
    expect([interactions().length, reference().estado]).toEqual([0, 'pendente'])
  })

  it('revogar só a autorização do vínculo avisa a jornada aberta', async () => {
    const { _id: contactId } = contact()
    const { _id: leadId } = seed(Lead, { companyId, clientId: null, contactId, filialId: null, etapa: 'lead', emAndamento: true, respondeuEm: new Date(), leadsAbsorvidos: [], origemMarketing: null })
    const prazo = { manifestadaEm: new Date(), validaAte: new Date(Date.now() + 30 * DAY), politicaVersao: 0 }
    seed(MarketingInteraction, { companyId, leadId, contactId, chave: 'web:formulario', canal: 'site', classificacao: 'campanha_site', natureza: 'aquisicao', web: { visitaId: 'visita-01' }, ocorridaEm: new Date(), venceEm: new Date(Date.now() + 30 * DAY), politicaVersao: 0, consentId: new Types.ObjectId(), autorizacao: prazo, bloqueadaEm: null, vinculo: null })
    const { codigo, comprovante } = await issue()
    await arriveMeta(textWith(codigo))
    expect(interactions()).toEqual([expect.objectContaining({ canal: 'site', vinculo: expect.objectContaining({ em: expect.any(Date) }) })])
    const aquisicao = JSON.stringify(rows(Lead)[0]!.origemMarketing)
    mocks.publish.mockClear()
    await call(postRevoke, { comprovante })
    expect(interactions()[0]).toMatchObject({ vinculo: null, bloqueadaEm: null })
    expect(JSON.stringify(rows(Lead)[0]!.origemMarketing)).toBe(aquisicao)
    expect(mocks.publish).toHaveBeenCalledTimes(1)
    expect(mocks.publish).toHaveBeenCalledWith(expect.objectContaining({ event: 'lead-updated', payload: expect.objectContaining({ leadId: String(leadId) }) }))
  })
})

describe('emissão pela rota pública', () => {
  it('comprovante de outro endereço não cobre visitas, sozinho nem ao lado de uma autorização daqui sem travessia', async () => {
    const fromShop = await consent(SHOP)
    expect(await issue({ comprovante: fromShop })).toMatchObject({ status: 200, codigo: null })
    const { visitas, local } = await visitThenConsent()
    expect((await issue({ comprovante: fromShop, outros: [local], visitas })).codigo).toBeNull()
    expect((await issue({ comprovante: local, outros: [fromShop], visitas })).codigo).toBeNull()
    expect(rows(MarketingWhatsAppReference)).toHaveLength(0)
  })

  /** Visita à loja anterior à autorização dada neste endereço. */
  async function visitThenConsent() {
    const visitas = [visit('visita-loja', Date.now())]
    await new Promise((resolve) => setTimeout(resolve, 5))
    return { visitas, local: await consent() }
  }

  /** Sai da loja com a origem e chega ao site, como o script faz. */
  async function cross(fromShop: string, local: string, visitas = [visit()], codigo = 'c'.repeat(48)) {
    await call(postTransfer, { sessao: await session(SHOP), codigo, destino: SITE, expiraEm: new Date(Date.now() + DAY).toISOString(), atribuicao: { comprovante: fromShop, visitas } }, SHOP)
    return (await call(postRedeem, { sessao: await session(), codigo, comprovante: local })).body.data.origem
  }

  it('travessia concluída com a mesma escolha emite; revogar em qualquer endereço invalida', async () => {
    const [fromShop, local] = [await consent(SHOP), await consent()]
    expect(await cross(fromShop, local)).toMatchObject({ comprovante: fromShop })
    expect((await issue({ comprovante: fromShop, outros: [local] })).codigo).toEqual(expect.any(String))
    await call(postRevoke, { comprovante: local })
    expect(reference()).toMatchObject({ estado: 'revogada', dados: null })
  })

  describe('travessia concluída pela versão anterior (ZC-94), sem registro no servidor', () => {
    /** Como a ZC-94 deixou: o navegador com os dois comprovantes e as visitas, o servidor sem a transferência nem a travessia. */
    async function legacy(before?: (fromShop: string, visitas: Array<ReturnType<typeof visit>>) => Promise<void>) {
      const fromShop = await consent(SHOP)
      const { visitas, local } = await visitThenConsent()
      await before?.(fromShop, visitas)
      expect(await cross(fromShop, local, visitas)).toMatchObject({ comprovante: fromShop })
      await call(postRedeem, { sessao: await session(), codigo: 'c'.repeat(48), comprovante: local, aplicada: true })
      for (const row of rows(MarketingWebManifestation)) delete row.travessias
      expect(rows(MarketingTransfer)).toHaveLength(0)
      return { fromShop, local, visitas }
    }

    const visited = () => interactions().map((item) => (item.web as { visitaId: string }).visitaId)
    it('com um formulário pendente na loja, voltar direto ao destino abre o WhatsApp sem a campanha; uma nova travessia a recupera', async () => {
      seed(MarketingForm, { companyId, siteId, identificador: 'contato', seletor: '', confirmacao: 'evento', confirmacaoValor: null, mapeamento: {}, ativo: true, filialId: null, etapa: 'lead' })
      const { fromShop, local, visitas } = await legacy(async (comprovante, origem) => {
        const body = { sessao: await session(SHOP), submissaoId: 'f'.repeat(20), campos: { nome: 'Ana' }, atribuicao: { comprovante, visitas: origem } }
        const req = new NextRequest('https://crm.test/api/entrada', { method: 'POST', headers: { origin: SHOP }, body: JSON.stringify(body) })
        expect((await postCapture(req, { params: Promise.resolve({ slug: 'acme', siteId: 'site-publico', formId: 'contato' }) })).status).toBeLessThan(300)
        await drain()
        expect(rows(MarketingSubmission)).toEqual([expect.objectContaining({ estado: 'pendente', pendencia: 'sem_celular', atribuicao: expect.objectContaining({ estado: 'pendente', manifestacaoId: expect.any(String) }) })])
      })
      expect(await issue({ comprovante: fromShop, outros: [local], visitas })).toMatchObject({ status: 200, codigo: null })
      expect(await cross(fromShop, local, visitas, 'd'.repeat(48))).toMatchObject({ comprovante: fromShop })
      const { codigo } = await issue({ comprovante: fromShop, outros: [local], visitas })
      await arriveMeta(textWith(codigo))
      expect(visited()).toEqual(['visita-loja'])
    })

    it('identifica a campanha coberta pela autorização daqui e deixa de fora a anterior a ela', async () => {
      const { fromShop, local, visitas } = await legacy()
      expect((await issue({ comprovante: fromShop, outros: [local], visitas })).codigo).toBeNull()
      const { codigo } = await issue({ comprovante: fromShop, outros: [local], visitas: [...visitas, visit('visita-daqui')] })
      await arriveMeta(textWith(codigo))
      expect(visited()).toEqual(['visita-daqui'])
      // A escolha da loja continua valendo para revogar.
      await call(postRevoke, { comprovante: fromShop })
      expect(interactions().filter((item) => !item.bloqueadaEm)).toHaveLength(0)
    })

    it('uma nova travessia recupera a campanha da loja', async () => {
      const { fromShop, local, visitas } = await legacy()
      expect(await cross(fromShop, local, visitas, 'd'.repeat(48))).toMatchObject({ comprovante: fromShop })
      const { codigo } = await issue({ comprovante: fromShop, outros: [local], visitas })
      await arriveMeta(textWith(codigo))
      expect(visited()).toEqual(['visita-loja'])
    })
  })

  it.each([['com o par gravado', false], ['da versão anterior, sem o par', true]])('duas travessias %s: a saída de uma não vale com o destino da outra', async (_caso, legacy) => {
    const shops = [await consent(SHOP), await consent(SHOP)] as const
    // A visita é anterior às duas autorizações daqui: sozinhas, elas não a cobrem.
    const { visitas, local: first } = await visitThenConsent()
    const pair = async (fromShop: string, local: string, codigo: string) => {
      expect(await cross(fromShop, local, visitas, codigo)).toMatchObject({ comprovante: fromShop })
      await call(postRedeem, { sessao: await session(), codigo, comprovante: local, aplicada: true })
      return { fromShop, local }
    }
    const [one, two] = [await pair(shops[0], first, 'c'.repeat(48)), await pair(shops[1], await consent(), 'd'.repeat(48))]
    expect(new Set([one.fromShop, one.local, two.fromShop, two.local]).size).toBe(4)
    if (legacy) for (const row of rows(MarketingWebManifestation)) delete row.travessias
    expect((await issue({ comprovante: one.fromShop, outros: [two.local], visitas })).codigo).toBeNull()
    expect((await issue({ comprovante: two.fromShop, outros: [one.local], visitas })).codigo).toBeNull()
    expect(rows(MarketingWhatsAppReference)).toHaveLength(0)
    if (!legacy) expect((await issue({ comprovante: one.fromShop, outros: [one.local], visitas })).codigo).toEqual(expect.any(String))
  })

  it('a travessia vale para quem recebeu, não para quem enviou', async () => {
    const local = await consent()
    const visitas = [visit('visita-daqui', Date.now())]
    await new Promise((resolve) => setTimeout(resolve, 5))
    const fromShop = await consent(SHOP)
    expect(await cross(fromShop, local)).toMatchObject({ comprovante: fromShop })
    expect((await issue({ comprovante: local, outros: [fromShop], visitas, origin: SHOP })).codigo).toBeNull()
    expect((await issue({ comprovante: local, outros: [fromShop], visitas })).codigo).toEqual(expect.any(String))
  })

  it('escolhas diferentes nos dois endereços não se somam', async () => {
    const [fromShop, local] = [await consent(SHOP, { compartilhamento: true }), await consent()]
    expect(await cross(fromShop, local)).toBeNull()
    expect((await issue({ comprovante: fromShop, outros: [local] })).codigo).toBeNull()
    expect((await issue({ comprovante: local, outros: [fromShop] })).codigo).toBeNull()
  })

  it('falha ao contar desfaz a emissão; repetir a solicitação emite uma vez e conta uma vez', async () => {
    const comprovante = await consent()
    failNext(MarketingWhatsAppButton, 'updateOne')
    expect((await issue({ comprovante })).status).toBe(500)
    expect([rows(MarketingWhatsAppReference).length, button('meta').emitidas]).toEqual([0, 0])
    const visitas = [visit()]
    const again = async () => (await call(postReference, { sessao: await session(), botao: 'meta', solicitacao: 'a'.repeat(20), atribuicao: { comprovante, visitas } })).body.data.referencia
    const codigo = await again()
    expect(codigo).toEqual(expect.any(String))
    expect(await again()).toBe(codigo)
    expect([rows(MarketingWhatsAppReference).length, button('meta').emitidas]).toEqual([1, 1])
  })

  it('falha ao ler os números não tira os formulários da configuração', async () => {
    seed(MarketingForm, { companyId, siteId, identificador: 'contato', seletor: '#contato', confirmacao: 'evento', confirmacaoValor: null, mapeamento: {}, ativo: true })
    expect((await call(getConfig)).body.data.whatsapp).toHaveLength(2)
    failNext(WhatsAppNumber, 'findOne')
    const { status, body } = await call(getConfig)
    expect(status).toBe(200)
    expect(body.data).toMatchObject({ formularios: [{ id: 'contato', seletor: '#contato' }], whatsapp: [] })
  })
})
