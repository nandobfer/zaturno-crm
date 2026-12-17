import { beforeEach, describe, expect, it, vi } from 'vitest'
import { planLimitsMock, campaignPlanQuotaMock } from '../../helpers/plan-limits'
import { NextRequest } from 'next/server'
import { assertCampaignFitsPlan } from '@/features/campaigns/dispatch/plan-quota'
import { PlanLimitError } from '@/features/company-plan/services/plan-limits'
import { CampaignRecipient } from '@/lib/db/models/CampaignRecipient'

const mocks = vi.hoisted(() => ({
  requireCompany: vi.fn(),
  campaign: null as Record<string, unknown> | null,
  findOneAndUpdate: vi.fn(),
  offer: null as Record<string, unknown> | null,
  branches: [] as Array<{ _id: string; uf: string; ativa: boolean }>,
  audience: vi.fn(),
  audienceScope: vi.fn(),
  insertMany: vi.fn(),
  recordAudit: vi.fn(),
  assertTemplate: vi.fn(),
  channelLimit: vi.fn(),
  requireNumber: vi.fn(),
  dispatchAction: vi.fn(),
  spendState: vi.fn(),
  agentAvailability: vi.fn(),
  products: [] as Array<{ _id: string; precos?: Array<{ uf: string; vigenteDesde: Date; valores: Record<string, number> }> }>,
}))

const chain = (value: unknown) => {
  const query = { select: () => query, sort: () => query, limit: () => query, lean: () => Promise.resolve(typeof value === 'function' ? (value as () => unknown)() : value) }
  return query
}

vi.mock('@/lib/db/models/WhatsAppWebInstance', async () => (await import('../../helpers/whatsapp-web')).noWebInstancesMock())
vi.mock('@/features/company-plan/services/plan-limits', () => planLimitsMock())
vi.mock('@/features/sales-agent/services/settings-service', () => ({ loadSalesAgentSettings: async () => ({ ativo: mocks.agentAvailability() }), salesAgentAiAvailability: async () => ({ available: true }) }))
vi.mock('@/features/whatsapp/costs/spend-status', () => ({ spendDecisionState: mocks.spendState }))
vi.mock('@/features/campaigns/dispatch/plan-quota', () => campaignPlanQuotaMock())
vi.mock('@/lib/auth/server', () => ({ requireCompany: mocks.requireCompany }))
vi.mock('@/lib/logger', () => ({ logApiError: vi.fn(), loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }) }))
vi.mock('@/features/campaigns/dispatch/actions', () => ({ runDispatchAction: mocks.dispatchAction }))
vi.mock('@/features/campaigns/services/dispatch-data', () => ({
  loadFixedData: vi.fn(async () => ({ campanha: { nome: 'Setembro' }, oferta: null, empresa: { nome: 'Acme' } })),
}))
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: mocks.recordAudit }))
vi.mock('@/lib/pusher/channels', () => ({ publishCompanyEvent: vi.fn() }))
vi.mock('@/features/users/services/company-members', () => ({ memberNames: vi.fn(async () => new Map()) }))
vi.mock('@/features/campaigns/services/audience-service', () => ({ computeAudience: mocks.audience, audienceScope: mocks.audienceScope }))
vi.mock('@/features/campaigns/services/campaign-template-service', () => ({ assertCampaignTemplate: mocks.assertTemplate }))
vi.mock('@/features/campaigns/services/channel-limit-service', () => ({ getChannelLimit: mocks.channelLimit }))
vi.mock('@/features/whatsapp/numbers/credentials', () => ({ WHATSAPP_NUMBER_REQUIRED: 'WHATSAPP_NUMBER_REQUIRED', requireCompanyNumber: mocks.requireNumber, findCompanyNumberDoc: async () => null }))
vi.mock('@/lib/db/models/Lead', () => ({ Lead: { aggregate: vi.fn(async () => []) } }))
vi.mock('@/lib/db/models/Client', () => ({ Client: { find: () => chain([]) } }))
vi.mock('@/lib/db/models/CustomField', () => ({
  CustomField: { find: () => chain([{ chave: 'categoria', rotulo: 'Categoria', tipo: 'lista', opcoes: ['Varejo', 'Indústria'], permissao: null, usos: { filtro: true } }]) },
}))
vi.mock('@/features/custom-fields/services/custom-field-service', () => ({ getActiveCustomFields: async () => [] }))
vi.mock('@/lib/db/models/Offer', () => ({ Offer: { findOne: () => chain(() => mocks.offer), find: () => chain([]) } }))
vi.mock('@/lib/db/models/Branch', () => ({ Branch: { find: () => chain(() => mocks.branches) } }))
vi.mock('@/lib/db/models/Product', () => ({ Product: { find: () => chain(() => mocks.products) } }))
vi.mock('@/lib/db/models/CampaignRecipient', () => ({ CampaignRecipient: { deleteMany: vi.fn(), insertMany: mocks.insertMany, aggregate: vi.fn(async () => []) } }))
vi.mock('@/lib/db/models/Campaign', () => ({
  Campaign: {
    findOne: () => chain(() => mocks.campaign),
    findOneAndUpdate: (...a: unknown[]) => chain(() => mocks.findOneAndUpdate(...a)),
  },
}))

import { POST as returnRoute } from '@/app/api/[slug]/campaigns/[id]/return/route'
import { runCampaignAction, updateCampaign } from '@/features/campaigns/services/campaign-service'
import { checkCampaignAction } from '@/features/campaigns/utils/lifecycle'
import { companyCtx, IDS } from '../../helpers/auth'

const ID = 'c0000000000000000000000c'
const OFFER_PRODUCT = 'd0d0d0d0d0d0d0d0d0d0d0d0'
const SINCE = new Date('2026-01-01T03:00:00Z')
const priced = (_id: string, valores: Record<string, Record<string, number>>) => ({ _id, precos: Object.entries(valores).map(([uf, v]) => ({ uf, vigenteDesde: SINCE, valores: v })) })
const offer = (itens: Array<{ productId: string; valor?: number }> = [{ productId: OFFER_PRODUCT }]) => ({
  filiais: 'todas', vigencia: { inicio: SINCE, fim: null },
  itens: itens.map((item) => ({ productId: item.productId, desconto: { tipo: 'percentual', valor: item.valor ?? 10 } })),
})
const OTHER = 'eeeeeeeeeeeeeeeeeeeeeeee'
const NUMBER = 'abababababababababababab'
const DAY = 86_400_000
const day = (offset: number) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date(Date.now() + offset * DAY))
const campaign = (over: Record<string, unknown> = {}) => ({
  _id: ID, companyId: IDS.companyA, codigo: 'CMP-0001', nome: 'Setembro', status: 'rascunho', offerId: 'f0000000000000000000000f',
  segmento: { filiais: 'todas', filtros: {} }, agenda: { inicio: new Date(`${day(1)}T12:00:00Z`), janela: { de: '08:30', ate: '17:30' }, porMinuto: 8 },
  periodo: { inicio: day(0), fim: day(30) },
  alocacao: { modo: 'filial', vendedores: [] }, publicoEstimado: { contatos: 10, clientes: 5 }, aprovacao: [], submetidaPor: null, ...over,
})
const params = { params: Promise.resolve({ slug: 'acme', id: ID }) }
const post = (body?: unknown) => new NextRequest('http://x', { method: 'POST', ...(body ? { body: JSON.stringify(body) } : {}) })

beforeEach(() => {
  vi.clearAllMocks()
  mocks.spendState.mockResolvedValue({ forNumber: () => ({ acaoEfetiva: 'so_avisar' }) })
  mocks.agentAvailability.mockReturnValue(true)
  mocks.campaign = campaign()
  mocks.offer = offer()
  mocks.branches = []
  mocks.products = [priced(OFFER_PRODUCT, { '*': { a_vista: 100 } })]
  mocks.assertTemplate.mockResolvedValue({ templateId: 't1', name: 'promo', header: null, body: { text: 'Olá, conheça a campanha {{1}}' }, buttons: [] })
  mocks.dispatchAction.mockResolvedValue(undefined)
  mocks.requireNumber.mockResolvedValue({ id: NUMBER, ativo: true })
  mocks.channelLimit.mockResolvedValue({ registrationId: 'reg', numero: 'Acme', tier: 'TIER_10K', limite: 10000 })
  mocks.audience.mockResolvedValue({ clientes: 5, contatos: 10, exclusoes: { foraFiliais: 0, foraFiltros: 0, semWhatsapp: 0, optOut: 0 }, incluidos: [] })
  mocks.audienceScope.mockResolvedValue({ filiais: null, vendedores: null })
  mocks.findOneAndUpdate.mockImplementation((_f: unknown, update: { $set: Record<string, unknown> }) => {
    mocks.campaign = { ...mocks.campaign!, ...update.$set }
    return mocks.campaign
  })
})

describe('alocação "Agente Atendente" (ZC-90)', () => {
  const agente = { modo: 'agente', vendedores: [], reservaHoras: 24 } as const
  const approvable = (over: Record<string, unknown> = {}) => campaign({ status: 'aguardando_aprovacao', submetidaPor: OTHER, alocacao: agente, template: { templateId: 't1', nome: 'promo', idioma: 'pt_BR', categoria: 'MARKETING' }, ...over })

  it('escolher o modo com o agente desligado → 422 SALES_AGENT_UNAVAILABLE, sem gravar', async () => {
    mocks.agentAvailability.mockReturnValue(false)
    await expect(updateCampaign(companyCtx(['gerente']), ID, { alocacao: agente })).rejects.toMatchObject({ status: 422, code: 'SALES_AGENT_UNAVAILABLE' })
    expect(mocks.findOneAndUpdate).not.toHaveBeenCalled()
  })

  it('com o agente ligado grava o modo sem vendedores', async () => {
    await updateCampaign(companyCtx(['gerente']), ID, { alocacao: { ...agente, vendedores: [OTHER] } })
    expect(mocks.findOneAndUpdate.mock.calls[0]![1].$set.alocacao).toEqual({ modo: 'agente', vendedores: [], reservaHoras: 24 })
  })

  it('submeter e aprovar com o agente desligado depois de salvo → 422, sem mudar o status', async () => {
    mocks.agentAvailability.mockReturnValue(false)
    mocks.campaign = campaign({ alocacao: agente })
    await expect(runCampaignAction(companyCtx(['gerente']), ID, 'submit')).rejects.toMatchObject({ status: 422, code: 'SALES_AGENT_UNAVAILABLE' })
    mocks.campaign = approvable()
    await expect(runCampaignAction(companyCtx(['gerente']), ID, 'approve')).rejects.toMatchObject({ status: 422, code: 'SALES_AGENT_UNAVAILABLE' })
    expect(mocks.insertMany).not.toHaveBeenCalled()
    expect(mocks.findOneAndUpdate).not.toHaveBeenCalled()
  })

  it('aprovar congela os destinatários SEM responsável (o vendedor vem da passagem do agente)', async () => {
    mocks.campaign = approvable()
    mocks.audience.mockResolvedValue({ clientes: 1, contatos: 1, exclusoes: {}, incluidos: [{ id: 'a1a1a1a1a1a1a1a1a1a1a1a1', contatos: [{ id: 'b1b1b1b1b1b1b1b1b1b1b1b1', whatsappValido: true }] }] })
    await runCampaignAction(companyCtx(['gerente']), ID, 'approve')
    expect(mocks.insertMany.mock.calls[0]![0]).toEqual([expect.objectContaining({ responsavelId: null })])
  })
})

describe('ciclo de vida', () => {
  it('aprovação com limite de gasto atingido recusa com 409 sem congelar público nem gravar', async () => {
    const available = 'b'.repeat(24)
    const forNumber = vi.fn((id: string | null) => id === NUMBER
      ? { escopo: 'numero', consumo: 100, limites: { numero: 100 }, aoAtingir: 'pausar_campanhas', acaoEfetiva: 'pausar_campanhas' }
      : { acaoEfetiva: 'so_avisar' })
    mocks.campaign = campaign({ whatsappNumberId: NUMBER, status: 'aguardando_aprovacao', submetidaPor: OTHER, template: { templateId: 't1', nome: 'promo', idioma: 'pt_BR', categoria: 'MARKETING', variaveis: { 'body.1': { tipo: 'campanha', campo: 'nome' } } } })
    mocks.spendState.mockResolvedValue({ plano: { limite: null }, forNumber })
    await expect(runCampaignAction(companyCtx(['gerente']), ID, 'approve')).rejects.toMatchObject({ status: 409, code: 'WHATSAPP_SPEND_LIMIT' })
    expect(mocks.audience).not.toHaveBeenCalled()
    expect(mocks.insertMany).not.toHaveBeenCalled()
    expect(mocks.findOneAndUpdate).not.toHaveBeenCalled()
    mocks.campaign.whatsappNumberId = available
    mocks.requireNumber.mockResolvedValue({ id: available, ativo: true })
    mocks.audience.mockResolvedValue({ clientes: 1, contatos: 1, exclusoes: {}, incluidos: [{ id: 'a1'.repeat(12), contatos: [{ id: 'b1'.repeat(12), whatsappValido: true }] }] })
    await expect(runCampaignAction(companyCtx(['gerente']), ID, 'approve')).resolves.toMatchObject({ status: 'agendada' })
    expect(forNumber.mock.calls).toEqual([[NUMBER], [available]])
  })
  it('sem o limite de 24 h do número, submeter trava (409) sem mudar o status', async () => {
    const { DomainError } = await import('@/lib/auth/company-route')
    mocks.channelLimit.mockRejectedValue(new DomainError(409, 'Limite de 24 h do número em desenvolvimento', 'CHANNEL_LIMIT_UNAVAILABLE'))
    await expect(runCampaignAction(companyCtx(['gerente']), ID, 'submit')).rejects.toMatchObject({ status: 409, code: 'CHANNEL_LIMIT_UNAVAILABLE' })
    expect(mocks.findOneAndUpdate).not.toHaveBeenCalled()
  })

  it('detalhe usa o limite real do número no plano; sem o limite, plano e término ficam vazios', async () => {
    const { getCampaign } = await import('@/features/campaigns/services/campaign-service')
    const detail = await getCampaign(companyCtx(['gerente']), ID)
    expect(detail.plano?.limiteDiario).toBe(10000)
    mocks.channelLimit.mockRejectedValue(new Error('meta fora'))
    const blind = await getCampaign(companyCtx(['gerente']), ID)
    expect(blind.plano).toBeNull()
    expect(blind.terminoPrevisto).toBeNull()
  })

  it('submeter → aguardando aprovação e registra quem submeteu', async () => {
    const result = await runCampaignAction(companyCtx(['gerente']), ID, 'submit')
    expect(result.status).toBe('aguardando_aprovacao')
    expect(String(mocks.findOneAndUpdate.mock.calls[0]![1].$set.submetidaPor)).toBe(IDS.user)
  })

  it('aprovar congela o público (só contatos com WhatsApp válido) e deixa a campanha Agendada para o motor de disparo', async () => {
    mocks.campaign = campaign({ status: 'aguardando_aprovacao', submetidaPor: IDS.user, template: { templateId: 't1', nome: 'promo', idioma: 'pt_BR', categoria: 'MARKETING', variaveis: { 'body.1': { tipo: 'campanha', campo: 'nome' } } } })
    // A autoaprovação continua exigindo a justificativa antes de qualquer outra coisa.
    await expect(runCampaignAction(companyCtx(['gerente']), ID, 'approve')).rejects.toMatchObject({ status: 400, code: 'JUSTIFICATION_REQUIRED' })
    expect(mocks.audience).not.toHaveBeenCalled()
    mocks.audience.mockResolvedValue({
      clientes: 1, contatos: 2, exclusoes: {},
      incluidos: [{ id: 'a1a1a1a1a1a1a1a1a1a1a1a1', contatos: [{ id: 'b1b1b1b1b1b1b1b1b1b1b1b1', whatsappValido: true }, { id: 'b2b2b2b2b2b2b2b2b2b2b2b2', whatsappValido: false }] }],
    })
    await runCampaignAction(companyCtx(['gerente']), ID, 'approve', { justificativa: 'Gerente ausente, campanha urgente' })
    expect(mocks.insertMany.mock.calls[0]![0]).toHaveLength(1)
    const $set = mocks.findOneAndUpdate.mock.calls[0]![1].$set
    expect($set.status).toBe('agendada')
    expect($set['disparo.templateEnviado']).toBe('promo')
    expect($set['disparo.textoEnviado']).toBe('Olá, conheça a campanha Setembro')
    expect($set['disparo.lease']).toBeNull()
    // ZC-37: o número de envio conferido fica gravado (fixo a partir da aprovação) e o limite é o dele.
    expect(String($set.whatsappNumberId)).toBe(NUMBER)
    expect(mocks.channelLimit).toHaveBeenCalledWith(expect.anything(), NUMBER)
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ acao: 'APROVAR', depois: expect.objectContaining({ destinatarios: 1, autoaprovacao: true }) }))
  })

  it('aprovar com público acima do saldo do plano (ZC-12) → 409 PLAN_LIMIT_REACHED, descarta o público congelado e não muda o status', async () => {
    mocks.campaign = campaign({ status: 'aguardando_aprovacao', submetidaPor: OTHER, template: { templateId: 't1', nome: 'promo', idioma: 'pt_BR', categoria: 'MARKETING' } })
    mocks.audience.mockResolvedValue({ clientes: 1, contatos: 1, exclusoes: {}, incluidos: [{ id: 'a1a1a1a1a1a1a1a1a1a1a1a1', contatos: [{ id: 'b1b1b1b1b1b1b1b1b1b1b1b1', whatsappValido: true }] }] })
    vi.mocked(assertCampaignFitsPlan).mockRejectedValueOnce(new PlanLimitError({ feature: 'destinatarios_mes', plano: 'Lua', limite: 0, necessario: 1, saldo: 0 }, true))
    await expect(runCampaignAction(companyCtx(['gerente']), ID, 'approve')).rejects.toMatchObject({ status: 409, code: 'PLAN_LIMIT_REACHED' })
    expect(assertCampaignFitsPlan).toHaveBeenCalledWith(IDS.companyA, 1)
    expect(vi.mocked(CampaignRecipient.deleteMany)).toHaveBeenCalledTimes(2)
    expect(mocks.findOneAndUpdate).not.toHaveBeenCalled()
  })

  it('aprovar sem nenhum contato com WhatsApp válido → 409 sem mudar o status', async () => {
    mocks.campaign = campaign({ status: 'aguardando_aprovacao', submetidaPor: OTHER, template: { templateId: 't1', nome: 'promo', idioma: 'pt_BR', categoria: 'MARKETING' } })
    await expect(runCampaignAction(companyCtx(['gerente']), ID, 'approve')).rejects.toMatchObject({ status: 409, code: 'EMPTY_AUDIENCE' })
    expect(mocks.findOneAndUpdate).not.toHaveBeenCalled()
  })

  it('aprovar sem número de WhatsApp (limite indisponível) → 409 sem congelar o público', async () => {
    const { DomainError } = await import('@/lib/auth/company-route')
    mocks.channelLimit.mockRejectedValue(new DomainError(409, 'O WhatsApp não está configurado para esta empresa.', 'WHATSAPP_NOT_CONFIGURED'))
    mocks.campaign = campaign({ status: 'aguardando_aprovacao', submetidaPor: OTHER })
    await expect(runCampaignAction(companyCtx(['gerente']), ID, 'approve')).rejects.toMatchObject({ status: 409, code: 'WHATSAPP_NOT_CONFIGURED' })
    expect(mocks.insertMany).not.toHaveBeenCalled()
    expect(mocks.findOneAndUpdate).not.toHaveBeenCalled()
  })

  it('ZC-37: número de envio desativado não submete nem aprova (409), sem mudar o status', async () => {
    const { DomainError } = await import('@/lib/auth/company-route')
    mocks.requireNumber.mockRejectedValue(new DomainError(409, 'O número de WhatsApp escolhido está desativado.', 'WHATSAPP_NUMBER_INACTIVE'))
    mocks.campaign = campaign({ whatsappNumberId: NUMBER })
    await expect(runCampaignAction(companyCtx(['gerente']), ID, 'submit')).rejects.toMatchObject({ status: 409, code: 'WHATSAPP_NUMBER_INACTIVE', message: 'O número de envio da campanha está desativado.' })
    mocks.campaign = campaign({ status: 'aguardando_aprovacao', submetidaPor: OTHER, whatsappNumberId: NUMBER })
    await expect(runCampaignAction(companyCtx(['gerente']), ID, 'approve')).rejects.toMatchObject({ status: 409, code: 'WHATSAPP_NUMBER_INACTIVE' })
    expect(mocks.insertMany).not.toHaveBeenCalled()
    expect(mocks.findOneAndUpdate).not.toHaveBeenCalled()
    expect(mocks.requireNumber).toHaveBeenCalledWith(IDS.companyA, NUMBER)
  })

  it('submeter grava o escopo de quem submeteu (#197)', async () => {
    const escopo = { filiais: null, vendedores: [IDS.user, null] }
    mocks.audienceScope.mockResolvedValue(escopo)
    await runCampaignAction(companyCtx(['vendedor']), ID, 'submit')
    expect(mocks.findOneAndUpdate.mock.calls[0]![1].$set.escopoPublico).toEqual(escopo)
    expect(mocks.audience.mock.calls[0]![3]).toEqual(escopo)
  })

  it('quem criou (createdBy) também cai na autoaprovação', () => {
    expect(checkCampaignAction('approve', { status: 'aguardando_aprovacao', userId: 'a', submetidaPor: 'b', authId: 'user_x', criadaPor: 'user_x' })).toMatchObject({ ok: false, code: 'JUSTIFICATION_REQUIRED' })
    expect(checkCampaignAction('approve', { status: 'aguardando_aprovacao', userId: 'a', submetidaPor: 'b', authId: 'user_x', criadaPor: 'user_x', justificativa: 'Justificativa válida' })).toMatchObject({ ok: true, to: 'agendada', autoaprovacao: true })
    expect(checkCampaignAction('approve', { status: 'aguardando_aprovacao', userId: 'a', submetidaPor: 'b', authId: 'user_y', criadaPor: 'user_x' })).toMatchObject({ ok: true, to: 'agendada' })
  })

  it('devolver exige observação com ao menos 5 caracteres', async () => {
    mocks.campaign = campaign({ status: 'aguardando_aprovacao', submetidaPor: OTHER })
    mocks.requireCompany.mockResolvedValue(companyCtx(['gerente']))
    expect((await returnRoute(post({ observacao: 'ok' }), params)).status).toBe(400)
    const res = await returnRoute(post({ observacao: 'Ajustar o público' }), params)
    expect(res.status).toBe(200)
    expect(mocks.campaign.status).toBe('rascunho')
  })

  it('retirar só por quem submeteu', () => {
    expect(checkCampaignAction('withdraw', { status: 'aguardando_aprovacao', userId: 'a', submetidaPor: 'b' })).toMatchObject({ ok: false, code: 'NOT_SUBMITTER' })
    expect(checkCampaignAction('withdraw', { status: 'aguardando_aprovacao', userId: 'a', submetidaPor: 'a' })).toMatchObject({ ok: true, to: 'rascunho' })
  })

  it('submeter confere o template no número de envio (formato antigo gravado conta como sem template)', async () => {
    const { DomainError } = await import('@/lib/auth/company-route')
    mocks.campaign = campaign({ template: { nome: 'antigo', categoria: 'marketing', variaveisCampanha: {}, variaveisCadastro: {} } })
    mocks.assertTemplate.mockRejectedValue(new DomainError(409, 'Escolha o template', 'NO_TEMPLATE'))
    await expect(runCampaignAction(companyCtx(['gerente']), ID, 'submit')).rejects.toMatchObject({ code: 'NO_TEMPLATE' })
    expect(mocks.assertTemplate).toHaveBeenCalledWith(expect.anything(), null, NUMBER)
    expect(mocks.findOneAndUpdate).not.toHaveBeenCalled()
  })

  it('ações de disparo (iniciar, pausar, retomar, concluir, abortar) vão para o motor, sem conferir o template', async () => {
    for (const [status, action] of [['pausada', 'resume'], ['agendada', 'start'], ['em_disparo', 'pause'], ['em_disparo', 'complete'], ['agendada', 'abort']] as const) {
      mocks.campaign = campaign({ status })
      await runCampaignAction(companyCtx(['admin']), ID, action)
      expect(mocks.dispatchAction).toHaveBeenLastCalledWith(expect.anything(), expect.objectContaining({ status }), action)
    }
    // Fora do status, a validação do ciclo de vida responde antes.
    mocks.dispatchAction.mockClear()
    mocks.campaign = campaign({ status: 'rascunho' })
    await expect(runCampaignAction(companyCtx(['admin']), ID, 'abort')).rejects.toMatchObject({ status: 409, code: 'INVALID_STATUS' })
    expect(mocks.dispatchAction).not.toHaveBeenCalled()
    expect(mocks.assertTemplate).not.toHaveBeenCalled()
  })

  it('iniciar ou retomar campanha com o período encerrado → 409 sem mexer no disparo', async () => {
    mocks.campaign = campaign({ status: 'pausada', periodo: { inicio: day(-30), fim: day(-1) } })
    await expect(runCampaignAction(companyCtx(['admin']), ID, 'resume')).rejects.toMatchObject({ status: 409, code: 'CAMPAIGN_EXPIRED' })
    expect(mocks.dispatchAction).not.toHaveBeenCalled()
  })

  it('edição só em rascunho/agendada', async () => {
    mocks.campaign = campaign({ status: 'aguardando_aprovacao' })
    await expect(updateCampaign(companyCtx(['gerente']), ID, { nome: 'Outro nome' })).rejects.toMatchObject({ status: 409, code: 'NOT_EDITABLE' })
  })

  it('PATCH parcial não preenche os padrões (regras, metas, oferta e período ausentes não são apagados)', async () => {
    const { campaignUpdateSchema } = await import('@/features/campaigns/schemas')
    expect(campaignUpdateSchema.parse({ nome: 'Outro nome' })).toEqual({ nome: 'Outro nome' })
  })

  it('oferta escolhida inativa não submete; público vazio impede submissão', async () => {
    mocks.offer = null
    await expect(runCampaignAction(companyCtx(['gerente']), ID, 'submit')).rejects.toMatchObject({ code: 'OFFER_UNAVAILABLE' })
    mocks.offer = offer()
    mocks.audience.mockResolvedValue({ clientes: 0, contatos: 0, exclusoes: { foraFiliais: 3, foraFiltros: 0, semWhatsapp: 0, optOut: 0 }, incluidos: [] })
    await expect(runCampaignAction(companyCtx(['gerente']), ID, 'submit')).rejects.toMatchObject({ code: 'EMPTY_AUDIENCE' })
  })

  it('sem oferta submete (a etapa Oferta não trava); produtos avulsos exigem ao menos um produto ativo', async () => {
    mocks.offer = null
    mocks.campaign = campaign({ offerId: null, oferta: { modo: 'nenhuma', productIds: [] } })
    expect((await runCampaignAction(companyCtx(['gerente']), ID, 'submit')).status).toBe('aguardando_aprovacao')
    mocks.findOneAndUpdate.mockClear()
    mocks.campaign = campaign({ offerId: null, oferta: { modo: 'produtos', productIds: ['b1b1b1b1b1b1b1b1b1b1b1b1'] } })
    await expect(runCampaignAction(companyCtx(['gerente']), ID, 'submit')).rejects.toMatchObject({ code: 'NO_PRODUCTS' })
    // Produto ativo sem preço não conta como produto da campanha (#54).
    mocks.products = [{ _id: 'b1b1b1b1b1b1b1b1b1b1b1b1', precos: [] }]
    await expect(runCampaignAction(companyCtx(['gerente']), ID, 'submit')).rejects.toMatchObject({ code: 'NO_PRODUCTS' })
    // Produto grátis (R$ 0,00) entra como brinde (ZC-35).
    mocks.products = [{ _id: 'b1b1b1b1b1b1b1b1b1b1b1b1', precos: [{ uf: '*', vigenteDesde: new Date('2026-01-01T03:00:00Z'), valores: { a_vista: 0 } }] }]
    expect((await runCampaignAction(companyCtx(['gerente']), ID, 'submit')).status).toBe('aguardando_aprovacao')
    mocks.products = []
  })

  it('oferta sem nenhum produto com preço nas UFs da campanha não submete (#132); produto grátis basta (ZC-35)', async () => {
    const semPreco = 'e0e0e0e0e0e0e0e0e0e0e0e0'
    mocks.offer = offer([{ productId: semPreco }])
    mocks.products = [priced(semPreco, { '*': { '6x': 10 } })]
    await expect(runCampaignAction(companyCtx(['gerente']), ID, 'submit')).rejects.toMatchObject({ status: 409, code: 'OFFER_WITHOUT_PRICE', message: expect.stringContaining('não tem produto com preço nas UFs da campanha') })
    expect(mocks.findOneAndUpdate).not.toHaveBeenCalled()
    // Produto grátis entra como brinde.
    mocks.products = [priced(semPreco, { '*': { a_vista: 0 } })]
    expect((await runCampaignAction(companyCtx(['gerente']), ID, 'submit')).status).toBe('aguardando_aprovacao')
  })

  it('o preço da oferta na submissão vale nas UFs das filiais do segmento que estão na oferta (#132)', async () => {
    const PR = 'a1a1a1a1a1a1a1a1a1a1a1a1'
    const SC = 'a2a2a2a2a2a2a2a2a2a2a2a2'
    mocks.branches = [{ _id: PR, uf: 'PR', ativa: true }, { _id: SC, uf: 'SC', ativa: true }]
    // Sem preço no PR (linha própria sem o à vista); em SC vale o de Todas as UFs.
    mocks.products = [priced(OFFER_PRODUCT, { '*': { a_vista: 100 }, PR: { '6x': 10 } })]
    mocks.offer = offer([{ productId: OFFER_PRODUCT, valor: 0 }])
    mocks.campaign = campaign({ segmento: { filiais: [PR], filtros: {} } })
    await expect(runCampaignAction(companyCtx(['gerente']), ID, 'submit')).rejects.toMatchObject({ code: 'OFFER_WITHOUT_PRICE' })
    mocks.campaign = campaign({ segmento: { filiais: [PR, SC], filtros: {} } })
    expect((await runCampaignAction(companyCtx(['gerente']), ID, 'submit')).status).toBe('aguardando_aprovacao')
  })

  it('período: obrigatório, início a partir de hoje e envios dentro dele', async () => {
    mocks.campaign = campaign({ periodo: null })
    await expect(runCampaignAction(companyCtx(['gerente']), ID, 'submit')).rejects.toMatchObject({ status: 422, code: 'INVALID_PERIOD' })
    mocks.campaign = campaign({ periodo: { inicio: day(-2), fim: day(10) } })
    await expect(runCampaignAction(companyCtx(['gerente']), ID, 'submit')).rejects.toMatchObject({ code: 'INVALID_PERIOD', message: expect.stringContaining('anterior a hoje') })
    mocks.campaign = campaign({ periodo: { inicio: day(5), fim: day(10) } })
    await expect(runCampaignAction(companyCtx(['gerente']), ID, 'submit')).rejects.toMatchObject({ code: 'INVALID_PERIOD', message: expect.stringContaining('dentro do período') })
    expect(mocks.findOneAndUpdate).not.toHaveBeenCalled()
  })
})

describe('campanha agendada', () => {
  it('editar campanha agendada volta ao rascunho e descarta o público congelado', async () => {
    mocks.campaign = campaign({ status: 'agendada', disparo: {} })
    await updateCampaign(companyCtx(['gerente']), ID, { nome: 'Outro nome' })
    expect(mocks.campaign.status).toBe('rascunho')
  })
})

describe('campos do cliente no segmento (ZC-87)', () => {
  const categoria = (...valores: string[]) => ({ filiais: 'todas' as const, filtros: { camposCliente: [{ chave: 'categoria', valores }] } })

  it('editar: a estimativa usa a mesma grafia gravada (opção sem acento/caixa)', async () => {
    await updateCampaign(companyCtx(['gerente']), ID, { segmento: categoria('INDUSTRIA') })
    expect(mocks.audience).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ filtros: { camposCliente: [{ chave: 'categoria', valores: ['Indústria'] }] } }), expect.anything(), undefined)
    expect((mocks.campaign!.segmento as { filtros: unknown }).filtros).toMatchObject({ camposCliente: [{ chave: 'categoria', valores: ['Indústria'] }] })
  })

  it('aprovar congela o público calculado com o filtro gravado e grava só esses destinatários', async () => {
    const cliente = 'a1'.repeat(12)
    mocks.campaign = campaign({
      whatsappNumberId: NUMBER, status: 'aguardando_aprovacao', submetidaPor: OTHER, segmento: categoria('Varejo'),
      template: { templateId: 't1', nome: 'promo', idioma: 'pt_BR', categoria: 'MARKETING', variaveis: { 'body.1': { tipo: 'campanha', campo: 'nome' } } },
    })
    mocks.audience.mockResolvedValue({ clientes: 1, contatos: 1, exclusoes: {}, incluidos: [{ id: cliente, contatos: [{ id: 'b1'.repeat(12), whatsappValido: true }] }] })
    await expect(runCampaignAction(companyCtx(['gerente']), ID, 'approve')).resolves.toMatchObject({ status: 'agendada' })
    expect(mocks.audience.mock.calls[0]![1]).toMatchObject({ filtros: { camposCliente: [{ chave: 'categoria', valores: ['Varejo'] }] } })
    const recipients = mocks.insertMany.mock.calls.flatMap(([docs]) => docs as Array<{ clientId: unknown }>)
    expect(recipients.map((doc) => String(doc.clientId))).toEqual([cliente])
  })
})
