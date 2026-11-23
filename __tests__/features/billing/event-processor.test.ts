import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { NormalizedEvent } from '@/lib/payments/types'
import { billingCollection, type BillingCollection } from '../../helpers/billing-models'

const COMPANY = '65a000000000000000000001'
const mocks = vi.hoisted(() => ({
  subs: null as unknown as BillingCollection,
  intents: null as unknown as BillingCollection,
  payments: null as unknown as BillingCollection,
  companies: null as unknown as BillingCollection,
  apply: vi.fn(async () => true),
  end: vi.fn(async () => true),
  notify: vi.fn(),
  publish: vi.fn(async () => undefined),
  audit: vi.fn(),
  cancel: vi.fn(async () => undefined),
}))

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/logger', () => ({ loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }) }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: mocks.audit }))
vi.mock('@/lib/db/models/BillingSubscription', () => ({ get BillingSubscription() { return mocks.subs } }))
vi.mock('@/lib/db/models/BillingCheckoutIntent', () => ({ get BillingCheckoutIntent() { return mocks.intents } }))
vi.mock('@/lib/db/models/BillingPayment', () => ({ get BillingPayment() { return mocks.payments } }))
vi.mock('@/lib/db/models/Company', () => ({ get Company() { return mocks.companies } }))
vi.mock('@/features/billing/services/apply-plan', () => ({ applySubscribedPlan: mocks.apply, endSubscribedPlan: mocks.end, SYSTEM_ACTOR: { userId: 'system', authId: 'system' } }))
vi.mock('@/features/company-plan/services/plan-limits', () => ({ notifyTotalChanged: mocks.notify }))
vi.mock('@/features/company-plan/services/plan-events', () => ({ publishCompanyBillingChanged: mocks.publish }))

import { processBillingEvent } from '@/features/billing/services/event-processor'

const T0 = new Date('2026-11-05T15:00:00Z')
const DEC = new Date('2026-12-05T15:00:00Z')
const JAN = new Date('2027-01-05T15:00:00Z')
const ctx = { gatewayId: 'abacatepay', modo: 'teste', gateway: async () => ({ cancelSubscription: mocks.cancel }) as never, now: new Date('2026-11-05T16:00:00Z') }

let n = 0
function ev(tipo: NormalizedEvent['tipo'], over: Partial<NormalizedEvent> = {}): NormalizedEvent {
  n += 1
  return {
    eventId: `log_${n}`,
    eventoBruto: `subscription.${tipo}`,
    tipo,
    modo: 'teste',
    ocorridoEm: new Date(T0.getTime() + n * 1000),
    subscriptionId: 'subs_1',
    subscriptionStatus: 'ativa',
    valorCentavos: 5000,
    ciclo: 'mensal',
    assinaturaCriadaEm: T0,
    customerId: 'cust_1',
    checkoutId: 'bill_1',
    checkoutExternalId: 'x',
    quantidade: 1,
    metadata: null,
    negocio: null,
    pagamento: { paymentId: `pay_${n}`, valorCentavos: 5000, pagoEm: T0, aprovado: true },
    periodoInicio: null,
    periodoFim: null,
    proximaCobranca: null,
    causa: null,
    cancelaNoFimDoCiclo: false,
    canceladaEm: null,
    trocaValorCentavos: null,
    ...over,
  }
}

const intent = (over: Record<string, unknown> = {}) => ({
  _id: 'i00000000000000000000001',
  companyId: COMPANY,
  gateway: 'abacatepay',
  modo: 'teste',
  tipo: 'plano',
  planoId: 'terra',
  planoNome: 'Terra',
  ciclo: 'mensal',
  versao: 2,
  quantidade: 1,
  precoCentavos: 5000,
  productId: 'prod_1',
  checkoutId: 'bill_1',
  estado: 'pendente',
  substituiAssinaturaId: null,
  criadaPor: 'u1',
  ...over,
})

const sub = () => mocks.subs.docs.find((doc) => doc.subscriptionId === 'subs_1')!

beforeEach(() => {
  vi.clearAllMocks()
  mocks.subs = billingCollection([['gateway', 'subscriptionId']])
  mocks.intents = billingCollection([], [intent()])
  mocks.payments = billingCollection([['gateway', 'paymentId']])
  mocks.companies = billingCollection([], [{ _id: COMPANY }])
})

describe('contratação (ZC-23, §8.1)', () => {
  it('vínculo pela intenção local (sem metadata): grava a assinatura, aplica o plano com desde = pagamento e conclui a intenção', async () => {
    const result = await processBillingEvent(ev('contratada'), ctx)
    expect(result).toEqual({ resultado: 'processado', motivo: null, companyId: COMPANY })
    expect(sub()).toMatchObject({ companyId: COMPANY, tipo: 'plano', planoId: 'terra', versao: 2, estado: 'ativa', vigente: true, periodoInicio: T0, periodoFim: DEC })
    expect(mocks.apply).toHaveBeenCalledWith(COMPANY, { planoId: 'terra', ciclo: 'mensal', desde: T0 }, 'Assinatura contratada')
    expect(mocks.intents.docs[0]!.estado).toBe('concluida')
    expect(mocks.payments.docs).toHaveLength(1)
    expect(mocks.audit).toHaveBeenCalledWith(expect.objectContaining({ entidade: 'Assinatura', acao: 'CRIAR', companyId: COMPANY }))
    expect(mocks.publish).toHaveBeenCalledWith(COMPANY)
  })

  it('idempotência: reenvio com id novo e o mesmo pagamento não reaplica o plano nem duplica o pagamento', async () => {
    const first = ev('contratada')
    await processBillingEvent(first, ctx)
    mocks.apply.mockClear()
    const resent = await processBillingEvent({ ...first, eventId: 'log_reenvio', ocorridoEm: new Date(first.ocorridoEm.getTime() + 5000) }, ctx)
    expect(resent.motivo).toBe('Contratação já registrada')
    expect(mocks.apply).not.toHaveBeenCalled()
    expect(mocks.payments.docs).toHaveLength(1)
  })

  it('falha ao aplicar o plano: a assinatura fica não vigente e o reenvio do MESMO evento (retentativa ou "Reprocessar") termina a ativação', async () => {
    const event = ev('contratada')
    mocks.apply.mockRejectedValueOnce(new Error('banco fora'))
    await expect(processBillingEvent(event, ctx)).rejects.toThrow('banco fora')
    expect(sub()).toMatchObject({ vigente: false, estado: 'ativa' })
    const retry = await processBillingEvent(event, ctx)
    expect(retry).toEqual({ resultado: 'processado', motivo: 'Ativação do plano concluída na nova tentativa', companyId: COMPANY })
    expect(mocks.apply).toHaveBeenCalledTimes(2)
    expect(mocks.apply).toHaveBeenLastCalledWith(COMPANY, { planoId: 'terra', ciclo: 'mensal', desde: T0 }, 'Assinatura contratada')
    expect(sub().vigente).toBe(true)
    expect(mocks.audit).toHaveBeenCalledWith(expect.objectContaining({ entidade: 'Assinatura', acao: 'CRIAR', depois: expect.objectContaining({ retomada: true }) }))
    expect(mocks.payments.docs).toHaveLength(1)
    // Depois de ativada, o reenvio não reaplica.
    mocks.apply.mockClear()
    expect((await processBillingEvent(event, ctx)).motivo).toBe('Contratação já registrada')
    expect(mocks.apply).not.toHaveBeenCalled()
  })

  it('a assinatura antiga substituída na troca de ciclo nunca volta a valer num reenvio da contratação dela', async () => {
    mocks.subs.docs.push({ _id: 'b00000000000000000000001', companyId: COMPANY, gateway: 'abacatepay', tipo: 'plano', subscriptionId: 'subs_old', estado: 'ativa', vigente: false, cancelamentoAgendadoPara: JAN, periodoFim: JAN, ancora: T0, planoId: 'terra', quantidade: 1, ultimoEventoEm: null })
    const result = await processBillingEvent(ev('contratada', { subscriptionId: 'subs_old', checkoutId: 'bill_old' }), ctx)
    expect(result.motivo).toBe('Contratação já registrada')
    expect(mocks.apply).not.toHaveBeenCalled()
  })

  it('bloco de vagas: soma ao limite (avisa o indicador), sem mexer no plano', async () => {
    mocks.intents = billingCollection([], [intent({ tipo: 'vagas', quantidade: 3 })])
    await processBillingEvent(ev('contratada', { quantidade: 3 }), ctx)
    expect(sub()).toMatchObject({ tipo: 'vagas', quantidade: 3, vigente: false })
    expect(mocks.apply).not.toHaveBeenCalled()
    expect(mocks.notify).toHaveBeenCalledWith(COMPANY, 'usuarios')
  })

  it('troca de ciclo: a contratação da nova agenda o cancelamento da antiga para o fim do período dela', async () => {
    mocks.subs.docs.push({ _id: 'old0000000000000000000001', companyId: COMPANY, gateway: 'abacatepay', tipo: 'plano', subscriptionId: 'subs_old', estado: 'ativa', vigente: true, periodoFim: JAN, cancelamentoAgendadoPara: null, planoId: 'terra', quantidade: 1 })
    mocks.intents = billingCollection([], [intent({ ciclo: 'anual', substituiAssinaturaId: 'old0000000000000000000001' })])
    await processBillingEvent(ev('contratada', { ciclo: 'anual' }), ctx)
    const old = mocks.subs.docs.find((doc) => doc.subscriptionId === 'subs_old')!
    expect(old).toMatchObject({ vigente: false, cancelamentoAgendadoPara: JAN })
    expect(sub()).toMatchObject({ vigente: true, ciclo: 'anual' })
  })

  it('sem intenção: vínculo pelo metadata; empresa inexistente ou sem vínculo → ignorado; outro modo → ignorado', async () => {
    mocks.intents = billingCollection()
    const meta = { tipo: 'plano', companyId: COMPANY, planoId: 'terra', planoNome: 'Terra', cobranca: 'mensal', versao: 1 }
    expect((await processBillingEvent(ev('contratada', { checkoutId: 'bill_x', metadata: meta, negocio: 'plano' }), ctx)).resultado).toBe('processado')
    mocks.subs = billingCollection([['gateway', 'subscriptionId']])
    expect(await processBillingEvent(ev('contratada', { checkoutId: 'bill_x', metadata: { ...meta, companyId: '65a0000000000000000000ff' }, negocio: 'plano' }), ctx)).toMatchObject({ resultado: 'ignorado', motivo: 'Empresa inexistente ou removida' })
    expect((await processBillingEvent(ev('contratada', { checkoutId: 'bill_x' }), ctx)).resultado).toBe('ignorado')
    expect(await processBillingEvent(ev('contratada', { modo: 'producao' }), ctx)).toMatchObject({ resultado: 'ignorado', motivo: 'Evento de outro modo (Modo Teste × produção)' })
  })
})

describe('ciclo de vida (ZC-23, §8.1 e §8.2)', () => {
  beforeEach(async () => {
    await processBillingEvent(ev('contratada'), ctx)
    vi.clearAllMocks()
  })

  it('renovação: período seguinte (âncora + 1 mês) e pagamento registrado; retentativa volta a ativa', async () => {
    await processBillingEvent(ev('cobranca_falhou'), ctx)
    expect(sub().estado).toBe('em_retentativa')
    await processBillingEvent(ev('renovada', { pagamento: { paymentId: 'pay_ren', valorCentavos: 5000, pagoEm: DEC, aprovado: true } }), ctx)
    expect(sub()).toMatchObject({ estado: 'ativa', periodoInicio: DEC, periodoFim: JAN, proximaCobranca: JAN })
    expect(mocks.payments.docs.some((doc) => doc.paymentId === 'pay_ren')).toBe(true)
  })

  it('fora de ordem: evento mais velho que o último aplicado não muda nada; renovação antiga não regride o período', async () => {
    await processBillingEvent(ev('renovada', { pagamento: { paymentId: 'pay_ren', valorCentavos: 5000, pagoEm: DEC, aprovado: true } }), ctx)
    const old = await processBillingEvent(ev('cobranca_falhou', { ocorridoEm: T0 }), ctx)
    expect(old).toMatchObject({ resultado: 'ignorado', motivo: 'Evento mais antigo que o último aplicado' })
    expect(sub().estado).toBe('ativa')
    expect(sub().periodoFim).toEqual(JAN)
  })

  it('cancelada por nós ou pelo portal: acesso até o fim do período pago, sem cortar agora', async () => {
    await processBillingEvent(ev('cancelada', { causa: 'portal_fim_ciclo', cancelaNoFimDoCiclo: true }), ctx)
    expect(sub()).toMatchObject({ estado: 'cancelada', causa: 'portal_fim_ciclo', acessoAte: DEC })
    expect(mocks.end).not.toHaveBeenCalled()
  })

  it('reembolso, contestação e retentativas esgotadas: corte imediato (plano volta ao padrão)', async () => {
    for (const causa of ['reembolso', 'contestacao', 'retentativas_esgotadas'] as const) {
      mocks.subs.docs.forEach((doc) => Object.assign(doc, { estado: 'ativa', acessoAte: null }))
      mocks.end.mockClear()
      await processBillingEvent(ev('cancelada', { causa }), ctx)
      expect(sub()).toMatchObject({ estado: 'encerrada', causa })
      expect(mocks.end).toHaveBeenCalledWith(COMPANY, ctx.now, `Assinatura encerrada (${causa})`)
    }
  })

  it('causa não listada: NEXT_CYCLE vale até o fim do período; NOW corta na hora (Q2)', async () => {
    await processBillingEvent(ev('cancelada', { causa: 'outro', cancelaNoFimDoCiclo: true }), ctx)
    expect(sub().estado).toBe('cancelada')
    Object.assign(sub(), { estado: 'ativa', acessoAte: null })
    await processBillingEvent(ev('cancelada', { causa: 'outro', cancelaNoFimDoCiclo: false }), ctx)
    expect(sub().estado).toBe('encerrada')
  })

  it('cancelamento sempre vence (mesmo chegando antes de uma renovação atrasada); depois, renovação é ignorada', async () => {
    await processBillingEvent(ev('cancelada', { causa: 'por_nos', ocorridoEm: new Date(T0.getTime() - 1000) }), ctx)
    expect(sub().estado).toBe('cancelada')
    expect((await processBillingEvent(ev('renovada'), ctx)).resultado).toBe('ignorado')
  })

  it('cancelamento prevalece sobre a renovação: agendado e não enviado → cancela na hora no gateway e mantém o fim original', async () => {
    Object.assign(sub(), { cancelamentoAgendadoPara: DEC, enviadoAoGatewayEm: null })
    const result = await processBillingEvent(ev('renovada', { pagamento: { paymentId: 'pay_ren', valorCentavos: 5000, pagoEm: DEC, aprovado: true } }), ctx)
    expect(result.motivo).toBe('Cancelamento agendado prevaleceu sobre a renovação')
    expect(mocks.cancel).toHaveBeenCalledWith('subs_1')
    expect(sub()).toMatchObject({ acessoAte: DEC, periodoFim: DEC })
    expect(sub().enviadoAoGatewayEm).toBeInstanceOf(Date)
  })

  it('troca pendente → aplicada: muda o plano assinado e aplica o plano novo (salvo sobreposição, decidida em applySubscribedPlan)', async () => {
    Object.assign(sub(), { trocaPendente: { planoId: 'sol', planoNome: 'Sol', productId: 'prod_sol', versao: 1, valorCentavos: 9000, pedidaEm: T0, vigenteEm: DEC } })
    await processBillingEvent(ev('troca_pendente', { trocaValorCentavos: 9000 }), ctx)
    expect(mocks.apply).not.toHaveBeenCalled()
    await processBillingEvent(ev('troca_aplicada', { valorCentavos: 9000, pagamento: { paymentId: 'pay_tr', valorCentavos: 9000, pagoEm: DEC, aprovado: true } }), ctx)
    expect(sub()).toMatchObject({ planoId: 'sol', planoNome: 'Sol', valorCentavos: 9000, trocaPendente: null })
    expect(mocks.apply).toHaveBeenCalledWith(COMPANY, { planoId: 'sol', ciclo: 'mensal', desde: DEC }, 'Troca de plano aplicada')
  })

  it('troca que o Zaturno não pediu é ignorada', async () => {
    expect((await processBillingEvent(ev('troca_aplicada'), ctx)).resultado).toBe('ignorado')
  })
})
