import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

/**
 * Edição de campanha com aprovação (#293): editar em Aguardando aprovação (só quem submeteu, sem pendência)
 * e a alteração de campanha em andamento (enviar, aprovar, devolver, retirar).
 */

const mocks = vi.hoisted(() => ({
  requireCompany: vi.fn(),
  campaign: null as Record<string, unknown> | null,
  findOneAndUpdate: vi.fn(),
  updateOne: vi.fn(),
  offer: null as Record<string, unknown> | null,
  audience: vi.fn(),
  recordAudit: vi.fn(),
  assertTemplate: vi.fn(),
  channelLimit: vi.fn(),
  recipients: [] as Array<{ _id: string; clientId: string }>,
  bulkWrite: vi.fn(),
  updateMany: vi.fn(),
  agentOn: true,
}))

const chain = (value: unknown) => {
  const query = { select: () => query, sort: () => query, limit: () => query, lean: () => Promise.resolve(typeof value === 'function' ? (value as () => unknown)() : value) }
  return query
}

vi.mock('@/lib/auth/server', () => ({ requireCompany: mocks.requireCompany }))
vi.mock('@/lib/logger', () => ({ logApiError: vi.fn(), loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }) }))
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: mocks.recordAudit }))
vi.mock('@/lib/pusher/channels', () => ({ publishCompanyEvent: vi.fn() }))
vi.mock('@/features/users/services/user-display-names', () => ({ userDisplayNames: vi.fn(async () => new Map([['aaaaaaaaaaaaaaaaaaaaaaaa', 'Bruno']])) }))
vi.mock('@/features/campaigns/services/audience-service', () => ({ computeAudience: mocks.audience, audienceScope: vi.fn(async () => ({ filiais: null, vendedores: null })) }))
vi.mock('@/features/campaigns/services/campaign-template-service', () => ({ assertCampaignTemplate: mocks.assertTemplate }))
vi.mock('@/features/campaigns/services/channel-limit-service', () => ({ getChannelLimit: mocks.channelLimit }))
// Número de envio da campanha (ZC-37): o único ativo da empresa.
vi.mock('@/features/whatsapp/numbers/credentials', () => ({ WHATSAPP_NUMBER_REQUIRED: 'WHATSAPP_NUMBER_REQUIRED', requireCompanyNumber: vi.fn(async () => ({ id: 'cccccccccccccccccccccccc', ativo: true })) }))
vi.mock('@/features/goal-types/services/goal-type-service', () => ({ goalTypesByIds: vi.fn(async () => new Map()) }))
vi.mock('@/lib/db/models/Lead', () => ({ Lead: { aggregate: vi.fn(async () => []) } }))
vi.mock('@/lib/db/models/Client', () => ({ Client: { find: () => chain([{ _id: 'b1b1b1b1b1b1b1b1b1b1b1b1', vendedorId: null }]) } }))
vi.mock('@/lib/db/models/Offer', () => ({ Offer: { findOne: () => chain(() => mocks.offer), find: () => chain([]) } }))
vi.mock('@/lib/db/models/Product', () => ({ Product: { find: () => chain([]) } }))
vi.mock('@/lib/db/models/CampaignRecipient', () => ({ CampaignRecipient: { deleteMany: vi.fn(), insertMany: vi.fn(), find: () => chain(() => mocks.recipients), bulkWrite: mocks.bulkWrite, updateMany: mocks.updateMany, aggregate: vi.fn(async () => []) } }))
vi.mock('@/features/sales-agent/services/settings-service', () => ({ loadSalesAgentSettings: async () => ({ ativo: mocks.agentOn }), salesAgentAiAvailability: async () => ({ available: true }) }))
vi.mock('@/lib/db/models/Campaign', () => ({
  Campaign: {
    findOne: () => chain(() => mocks.campaign),
    findOneAndUpdate: (...a: unknown[]) => chain(() => mocks.findOneAndUpdate(...a)),
    updateOne: (...a: unknown[]) => mocks.updateOne(...a),
  },
}))

import { POST as changeRoute, DELETE as withdrawRoute } from '@/app/api/[slug]/campaigns/[id]/change/route'
import { POST as approveChangeRoute } from '@/app/api/[slug]/campaigns/[id]/change/approve/route'
import { POST as returnChangeRoute } from '@/app/api/[slug]/campaigns/[id]/change/return/route'
import { getCampaign, runCampaignAction, updateCampaign } from '@/features/campaigns/services/campaign-service'
import { approveChange } from '@/features/campaigns/services/campaign-change-service'
import { AuthorizationError } from '@/lib/auth/errors'
import { companyCtx, IDS } from '../../helpers/auth'

const ID = 'c0000000000000000000000c'
const SENDER = 'aaaaaaaaaaaaaaaaaaaaaaaa'
const SELLER = 'b2b2b2b2b2b2b2b2b2b2b2b2'
const DAY = 86_400_000
const day = (offset: number) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date(Date.now() + offset * DAY))
const SENT_AT = new Date('2026-11-10T13:00:00.000Z')
const campaign = (over: Record<string, unknown> = {}) => ({
  _id: ID, companyId: IDS.companyA, codigo: 'CMP-0001', nome: 'Setembro', objetivo: '', regras: '', status: 'em_disparo', offerId: null,
  oferta: { modo: 'nenhuma', productIds: [] }, metas: [], template: null,
  segmento: { filiais: 'todas', filtros: {} }, agenda: { inicio: new Date(`${day(-2)}T12:00:00Z`), janela: { de: '08:30', ate: '17:30' }, porMinuto: 8 },
  periodo: { inicio: day(-2), fim: day(30) },
  alocacao: { modo: 'filial', vendedores: [], reservaHoras: 24 }, publicoEstimado: { contatos: 10, clientes: 5 }, aprovacao: [], submetidaPor: null,
  disparo: { planoEnvio: null }, alteracaoPendente: null,
  updatedAt: new Date('2026-11-12T10:00:00.000Z'), ...over,
})
/** Alteração no formato do `campaignChangeSchema`, a partir da campanha aprovada. */
const change = (over: Record<string, unknown> = {}) => ({
  nome: 'Setembro', objetivo: '', regras: '', metas: [], oferta: { modo: 'nenhuma', productIds: [] }, offerId: null,
  periodo: { fim: day(30) }, agenda: { janela: { de: '08:30', ate: '17:30' }, porMinuto: 8 }, alocacao: { modo: 'filial', vendedores: [], reservaHoras: 24 }, ...over,
})
const pending = (over: Record<string, unknown> = {}) => ({ campos: change({ periodo: { fim: day(45) }, agenda: { janela: { de: '08:00', ate: '18:00' }, porMinuto: 12 } }), enviadaPor: SENDER, enviadaEm: SENT_AT, ...over })
const params = { params: Promise.resolve({ slug: 'acme', id: ID }) }
const request = (method: string, body?: unknown) => new NextRequest('http://x', { method, ...(body ? { body: JSON.stringify(body) } : {}) })

beforeEach(() => {
  vi.clearAllMocks()
  mocks.campaign = campaign()
  mocks.offer = null
  mocks.recipients = []
  mocks.agentOn = true
  mocks.requireCompany.mockResolvedValue(companyCtx(['gerente']))
  mocks.assertTemplate.mockResolvedValue({})
  mocks.channelLimit.mockResolvedValue({ registrationId: 'reg', numero: 'Acme', tier: 'TIER_10K', limite: 10000 })
  mocks.audience.mockResolvedValue({ clientes: 5, contatos: 10, exclusoes: { foraFiliais: 0, foraFiltros: 0, semWhatsapp: 0, optOut: 0 }, incluidos: [] })
  mocks.updateOne.mockResolvedValue({ modifiedCount: 1 })
  mocks.findOneAndUpdate.mockImplementation((_f: unknown, update: { $set: Record<string, unknown> }) => {
    mocks.campaign = { ...mocks.campaign!, ...update.$set }
    return mocks.campaign
  })
})

describe('editar em Aguardando aprovação (#293, seção 2)', () => {
  it('quem submeteu salva sem retirar: continua em aprovação e o histórico registra a alteração', async () => {
    mocks.campaign = campaign({ status: 'aguardando_aprovacao', submetidaPor: IDS.user, periodo: { inicio: day(1), fim: day(30) }, agenda: { inicio: new Date(`${day(2)}T12:00:00Z`), janela: { de: '08:30', ate: '17:30' }, porMinuto: 8 } })
    const detail = await updateCampaign(companyCtx(['gerente']), ID, { nome: 'Setembro forte' })
    const [filter, update] = mocks.findOneAndUpdate.mock.calls[0]!
    expect(filter).toMatchObject({ status: 'aguardando_aprovacao' })
    expect(update.$set.status).toBeUndefined()
    expect(update.$push.aprovacao).toMatchObject({ acao: 'alterar_em_aprovacao' })
    expect(detail.status).toBe('aguardando_aprovacao')
    expect(detail.historico.map((item) => item.label)).not.toContain('Retirada da aprovação')
  })

  it('outra pessoa não edita em aprovação (409) e quem submeteu não volta a ter pendência', async () => {
    mocks.campaign = campaign({ status: 'aguardando_aprovacao', submetidaPor: SENDER, periodo: { inicio: day(1), fim: day(30) } })
    await expect(updateCampaign(companyCtx(['gerente']), ID, { nome: 'Outro nome' })).rejects.toMatchObject({ status: 409, code: 'NOT_EDITABLE' })
    mocks.campaign = campaign({ status: 'aguardando_aprovacao', submetidaPor: IDS.user, periodo: { inicio: day(1), fim: day(30) }, agenda: { inicio: null, janela: { de: '08:30', ate: '17:30' }, porMinuto: 8 } })
    await expect(updateCampaign(companyCtx(['gerente']), ID, { nome: 'Setembro forte' })).rejects.toMatchObject({ status: 409, code: 'NO_START_DATE' })
    expect(mocks.findOneAndUpdate).not.toHaveBeenCalled()
  })

  it('aprovar a campanha alterada depois da revisão (versão antiga) → 409 sem alterar nada', async () => {
    mocks.campaign = campaign({ status: 'aguardando_aprovacao', submetidaPor: SENDER, updatedAt: new Date('2026-11-02T00:00:00.000Z') })
    await expect(runCampaignAction(companyCtx(['gerente']), ID, 'approve', { versao: '2026-11-01T00:00:00.000Z' })).rejects.toMatchObject({ status: 409, code: 'STALE_CAMPAIGN' })
    expect(mocks.findOneAndUpdate).not.toHaveBeenCalled()
  })
})

describe('enviar a alteração de campanha em andamento (#293, seção 3)', () => {
  it('em envio: grava a alteração à parte, a campanha não muda e o histórico registra o envio', async () => {
    const response = await changeRoute(request('POST', change({ periodo: { fim: day(45) } })), params)
    expect(response.status).toBe(200)
    const [filter, update] = mocks.updateOne.mock.calls[0]!
    expect(filter).toMatchObject({ status: 'em_disparo', alteracaoPendente: null })
    expect(update.$set.alteracaoPendente).toMatchObject({ campos: { periodo: { fim: day(45) } } })
    expect(update.$set.periodo).toBeUndefined()
    expect(update.$push.aprovacao).toMatchObject({ acao: 'alteracao_enviar' })
  })

  it('campo travado (segmento ou início dos envios) é recusado pelo schema', async () => {
    expect((await changeRoute(request('POST', { ...change(), segmento: { filiais: 'todas', filtros: {} } }), params)).status).toBe(400)
    expect((await changeRoute(request('POST', change({ agenda: { inicio: new Date(), janela: { de: '08:30', ate: '17:30' }, porMinuto: 8 } })), params)).status).toBe(400)
    expect(mocks.updateOne).not.toHaveBeenCalled()
  })

  it('sem diferença, data fim no passado, janela na Ativa e outra pendente são recusados', async () => {
    const ctx = companyCtx(['gerente'])
    const { submitChange } = await import('@/features/campaigns/services/campaign-change-service')
    await expect(submitChange(ctx, ID, change() as never)).rejects.toMatchObject({ status: 422, code: 'NO_CHANGES' })
    await expect(submitChange(ctx, ID, change({ periodo: { fim: day(-1) } }) as never)).rejects.toMatchObject({ status: 422, code: 'INVALID_PERIOD' })
    mocks.campaign = campaign({ status: 'concluida' })
    await expect(submitChange(ctx, ID, change({ agenda: { janela: { de: '08:00', ate: '17:30' }, porMinuto: 8 } }) as never)).rejects.toMatchObject({ status: 422, code: 'FIELD_LOCKED' })
    mocks.campaign = campaign({ alteracaoPendente: pending() })
    await expect(submitChange(ctx, ID, change({ nome: 'Outro' }) as never)).rejects.toMatchObject({ status: 409, code: 'CHANGE_PENDING' })
    expect(mocks.updateOne).not.toHaveBeenCalled()
  })

  it('com alteração pendente, a campanha abre em leitura com o aviso e ninguém edita', async () => {
    mocks.campaign = campaign({ alteracaoPendente: pending() })
    const detail = await getCampaign(companyCtx(['gerente']), ID)
    expect(detail.modoEdicao).toBe('leitura')
    expect(detail.motivoBloqueioEdicao).toBe('Esta campanha tem uma alteração aguardando aprovação.')
    expect(detail.alteracaoPendente).toMatchObject({ enviadaPor: { id: SENDER, nome: 'Bruno' } })
    expect(detail.alteracao?.mudancas.map((line) => line.campo)).toEqual(['Data fim', 'Janela diária', 'Velocidade'])
    expect(detail.alteracao?.input.agenda.porMinuto).toBe(12)
  })

  it('slug inexistente ou sem acesso → 404; sem editar/submeter → 403; sem aprovar → 403 na aprovação', async () => {
    mocks.requireCompany.mockRejectedValueOnce(new AuthorizationError(404))
    expect((await changeRoute(request('POST', change({ nome: 'Outro' })), params)).status).toBe(404)
    mocks.requireCompany.mockResolvedValueOnce(companyCtx(['supervisor']))
    expect((await changeRoute(request('POST', change({ nome: 'Outro' })), params)).status).toBe(403)
    mocks.requireCompany.mockResolvedValueOnce(companyCtx(['vendedor']))
    expect((await approveChangeRoute(request('POST', {}), params)).status).toBe(403)
  })
})

describe('aprovar, devolver e retirar a alteração (#293, seção 3.4)', () => {
  it('aprovar aplica os campos (sem pausar) e grava o que mudou', async () => {
    mocks.campaign = campaign({ alteracaoPendente: pending() })
    const response = await approveChangeRoute(request('POST', { versao: SENT_AT.toISOString() }), params)
    expect(response.status).toBe(200)
    const [filter, update] = mocks.findOneAndUpdate.mock.calls[0]!
    expect(filter).toMatchObject({ 'alteracaoPendente.enviadaEm': SENT_AT })
    expect(update.$set).toMatchObject({ alteracaoPendente: null, 'periodo.fim': day(45), 'agenda.porMinuto': 12 })
    expect(update.$set.status).toBeUndefined()
    expect(update.$push.aprovacao.acao).toBe('alteracao_aprovar')
    expect(update.$push.aprovacao.diff.map((line: { campo: string }) => line.campo)).toEqual(['Data fim', 'Janela diária', 'Velocidade'])
  })

  it('na Ativa e só com responsáveis: reatribui só os destinatários pendentes', async () => {
    mocks.campaign = campaign({ status: 'concluida', alteracaoPendente: pending({ campos: change({ alocacao: { modo: 'manual', vendedores: [SELLER], reservaHoras: 48 } }) }) })
    mocks.recipients = [{ _id: 'r1', clientId: 'b1b1b1b1b1b1b1b1b1b1b1b1' }]
    await approveChange(companyCtx(['gerente']), ID)
    const [ops] = mocks.bulkWrite.mock.calls[0]!
    expect(ops[0].updateOne.filter).toMatchObject({ _id: 'r1', status: 'pendente' })
    expect(String(ops[0].updateOne.update.$set.responsavelId)).toBe(SELLER)
  })

  it('ZC-90: passar a "Agente Atendente" deixa os pendentes sem responsável e grava o modo na linha do que mudou', async () => {
    mocks.campaign = campaign({ alteracaoPendente: pending({ campos: change({ alocacao: { modo: 'agente', vendedores: [], reservaHoras: 24 } }) }) })
    mocks.recipients = [{ _id: 'r1', clientId: 'b1b1b1b1b1b1b1b1b1b1b1b1' }]
    await approveChange(companyCtx(['gerente']), ID)
    expect(mocks.updateMany).toHaveBeenCalledWith(expect.objectContaining({ status: 'pendente' }), { $set: { responsavelId: null } })
    expect(mocks.bulkWrite).not.toHaveBeenCalled()
    const update = mocks.findOneAndUpdate.mock.calls[0]![1]
    expect(update.$set.alocacao).toMatchObject({ modo: 'agente', vendedores: [] })
    expect(update.$push.aprovacao.diff).toContainEqual({ campo: 'Responsáveis pelas respostas', antes: 'Por filial (vendedor do cliente)', depois: 'Agente Atendente' })
  })

  it('ZC-90: enviar ou aprovar a passagem a "Agente Atendente" com o agente desligado → 422, sem gravar', async () => {
    mocks.agentOn = false
    const { submitChange } = await import('@/features/campaigns/services/campaign-change-service')
    await expect(submitChange(companyCtx(['gerente']), ID, change({ alocacao: { modo: 'agente', vendedores: [], reservaHoras: 24 } }) as never)).rejects.toMatchObject({ status: 422, code: 'SALES_AGENT_UNAVAILABLE' })
    expect(mocks.updateOne).not.toHaveBeenCalled()
    mocks.campaign = campaign({ alteracaoPendente: pending({ campos: change({ alocacao: { modo: 'agente', vendedores: [], reservaHoras: 24 } }) }) })
    await expect(approveChange(companyCtx(['gerente']), ID)).rejects.toMatchObject({ status: 422, code: 'SALES_AGENT_UNAVAILABLE' })
    expect(mocks.findOneAndUpdate).not.toHaveBeenCalled()
  })

  it('ZC-90: campanha já em "Agente Atendente" com o agente desligado aprova alteração de outro campo', async () => {
    mocks.agentOn = false
    const agente = { modo: 'agente', vendedores: [], reservaHoras: 24 }
    mocks.campaign = campaign({ alocacao: agente, alteracaoPendente: pending({ campos: change({ nome: 'Outro', alocacao: agente }) }) })
    await approveChange(companyCtx(['gerente']), ID)
    expect(mocks.findOneAndUpdate.mock.calls[0]![1].$set.nome).toBe('Outro')
  })

  it('falha na reatribuição depois de aprovar: a aprovação vale e a auditoria registra a falha', async () => {
    mocks.campaign = campaign({ status: 'concluida', alteracaoPendente: pending({ campos: change({ alocacao: { modo: 'manual', vendedores: [SELLER], reservaHoras: 48 } }) }) })
    mocks.recipients = [{ _id: 'r1', clientId: 'b1b1b1b1b1b1b1b1b1b1b1b1' }]
    mocks.bulkWrite.mockRejectedValueOnce(new Error('write conflict'))
    await approveChange(companyCtx(['gerente']), ID)
    expect(mocks.findOneAndUpdate.mock.calls[0]![1].$set.alteracaoPendente).toBeNull()
    expect(JSON.stringify(mocks.recordAudit.mock.calls)).toContain('"reatribuicaoFalhou":true')
  })

  it('quem enviou só aprova com justificativa (autoaprovação); versão antiga → 409', async () => {
    mocks.campaign = campaign({ alteracaoPendente: pending({ enviadaPor: IDS.user }) })
    await expect(approveChange(companyCtx(['gerente']), ID)).rejects.toMatchObject({ status: 400, code: 'JUSTIFICATION_REQUIRED' })
    await expect(approveChange(companyCtx(['gerente']), ID, { justificativa: 'Gerente de férias, ajuste urgente', versao: '2026-01-01T00:00:00.000Z' })).rejects.toMatchObject({ status: 409, code: 'STALE_CHANGE' })
    await approveChange(companyCtx(['gerente']), ID, { justificativa: 'Gerente de férias, ajuste urgente' })
    expect(mocks.findOneAndUpdate.mock.calls[0]![1].$push.aprovacao).toMatchObject({ acao: 'alteracao_autoaprovar', observacao: 'Gerente de férias, ajuste urgente' })
  })

  it('devolver exige observação; retirar é só de quem enviou; os dois descartam sem mudar a campanha', async () => {
    mocks.campaign = campaign({ alteracaoPendente: pending() })
    expect((await returnChangeRoute(request('POST', { observacao: 'ok' }), params)).status).toBe(400)
    expect((await returnChangeRoute(request('POST', { observacao: 'Data fim longe demais' }), params)).status).toBe(200)
    expect(mocks.updateOne.mock.calls[0]![1]).toMatchObject({ $set: { alteracaoPendente: null }, $push: { aprovacao: { acao: 'alteracao_devolver', observacao: 'Data fim longe demais' } } })
    expect((await withdrawRoute(request('DELETE'), params)).status).toBe(403)
    mocks.campaign = campaign({ alteracaoPendente: pending({ enviadaPor: IDS.user }) })
    expect((await withdrawRoute(request('DELETE'), params)).status).toBe(200)
    expect(mocks.updateOne.mock.calls.at(-1)![1]).toMatchObject({ $push: { aprovacao: { acao: 'alteracao_retirar' } } })
  })

  it('campanha encerrada com alteração pendente: a leitura descarta e registra no histórico', async () => {
    mocks.campaign = campaign({ status: 'concluida', periodo: { inicio: day(-30), fim: day(-1) }, alteracaoPendente: pending() })
    await getCampaign(companyCtx(['gerente']), ID)
    expect(mocks.updateOne.mock.calls[0]![1]).toMatchObject({ $set: { alteracaoPendente: null }, $push: { aprovacao: { acao: 'alteracao_descartar_encerrada', userId: null } } })
  })
})
