import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  loadNumber: vi.fn(),
  setNumberStatus: vi.fn(),
  beginAttempt: vi.fn(),
  finishAttempt: vi.fn(),
  sendViaMeta: vi.fn(),
  guard: vi.fn(),
  recordSent: vi.fn(),
  webInstance: null as Record<string, unknown> | null,
  sendViaEvolution: vi.fn(),
}))

vi.mock('@/lib/logger', () => ({ loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }), logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }))
vi.mock('@/lib/integrations/debug', () => ({ integrationDebug: () => ({ error: vi.fn(), warn: vi.fn(), request: vi.fn(), response: vi.fn() }) }))
vi.mock('@/features/whatsapp/numbers/credentials', () => ({ loadNumber: mocks.loadNumber, setNumberStatus: mocks.setNumberStatus }))
vi.mock('@/features/whatsapp/idempotency/send-attempts', () => ({ beginAttempt: mocks.beginAttempt, finishAttempt: mocks.finishAttempt }))
vi.mock('@/features/whatsapp/meta/send', () => ({ sendViaMeta: mocks.sendViaMeta }))
vi.mock('@/features/whatsapp/costs/spend-guard', () => ({ checkSpendGuard: mocks.guard }))
vi.mock('@/features/whatsapp/sent/record-sent', () => ({ recordSentMessage: mocks.recordSent }))
vi.mock('@/features/whatsapp/numbers/directory', () => ({ findWebInstanceDoc: async () => mocks.webInstance }))
vi.mock('@/features/whatsapp/evolution/send', () => ({ sendViaEvolution: mocks.sendViaEvolution }))

import { sendOutbound, WHATSAPP_NOT_CONFIGURED } from '@/features/whatsapp/outbound'
import { Metrics, runtime } from '@/lib/analytics/metrics'

const NUMBER = { id: 'n1', companyId: 'c1', wabaId: 'w1', phoneNumberId: 'p1', appId: 'a1', accessToken: 'tok', appSecret: 's', situacao: 'conectada', displayPhoneNumber: null, ativo: true }
const input = { to: '+55 (41) 99999-0000', payload: { type: 'text' as const, text: 'Olá' }, idempotencyKey: 'k1', messageId: 'm1', companyId: 'c1', whatsappNumberId: 'n1', origem: 'manual' as const }
const NOT_CONFIGURED = { status: 'failed', errorCode: WHATSAPP_NOT_CONFIGURED, errorMessage: 'O WhatsApp não está configurado para esta empresa.', retryable: false }

beforeEach(() => {
  vi.clearAllMocks()
  mocks.loadNumber.mockResolvedValue(NUMBER)
  mocks.beginAttempt.mockResolvedValue({ kind: 'run', attemptId: 'att1', tentativas: 1 })
  mocks.finishAttempt.mockResolvedValue(undefined)
  mocks.sendViaMeta.mockResolvedValue({ status: 'sent', providerMessageId: 'wamid.1' })
  mocks.guard.mockResolvedValue({ allowed: true })
  mocks.recordSent.mockResolvedValue(undefined)
  mocks.webInstance = null
  mocks.sendViaEvolution.mockResolvedValue({ status: 'sent', providerMessageId: 'WEB1' })
})

describe('ZC-47: envio por instância de WhatsApp Web', () => {
  const WEB = { _id: 'i1', companyId: 'c1', evolutionName: 'zt_i1', ativo: true, removidaEm: null, state: 'open' }

  it('R2: sem guarda de gasto e sem registro de custo; grava a chave com o id da Evolution', async () => {
    mocks.webInstance = WEB
    expect(await sendOutbound({ ...input, whatsappNumberId: 'i1', origem: 'campanha' as const })).toEqual({ status: 'sent', providerMessageId: 'WEB1', chamadaEm: expect.any(Date), aceitoEm: expect.any(Date) })
    expect(mocks.sendViaEvolution).toHaveBeenCalledWith(WEB, '5541999990000', input.payload)
    expect(mocks.guard).not.toHaveBeenCalled()
    expect(mocks.recordSent).not.toHaveBeenCalled()
    expect(mocks.sendViaMeta).not.toHaveBeenCalled()
    expect(mocks.loadNumber).not.toHaveBeenCalled()
    expect(mocks.finishAttempt).toHaveBeenCalledWith('att1', { status: 'sent', providerMessageId: 'WEB1', chamadaEm: expect.any(Date), aceitoEm: expect.any(Date) })
  })

  it('desconectada → WHATSAPP_WEB_DISCONNECTED; desativada → inativo; removida → não configurado, sem chamar a Evolution', async () => {
    mocks.webInstance = { ...WEB, state: 'close' }
    expect(await sendOutbound({ ...input, whatsappNumberId: 'i1' })).toEqual({ status: 'failed', errorCode: 'WHATSAPP_WEB_DISCONNECTED', errorMessage: 'A instância de WhatsApp Web está desconectada.', retryable: false })
    mocks.webInstance = { ...WEB, ativo: false }
    expect(await sendOutbound({ ...input, whatsappNumberId: 'i1' })).toMatchObject({ status: 'failed', errorCode: 'WHATSAPP_NUMBER_INACTIVE' })
    mocks.webInstance = { ...WEB, removidaEm: new Date() }
    expect(await sendOutbound({ ...input, whatsappNumberId: 'i1' })).toEqual(NOT_CONFIGURED)
    expect(mocks.sendViaEvolution).not.toHaveBeenCalled()
    expect(mocks.beginAttempt).not.toHaveBeenCalled()
  })
})

describe('ZC-45: registro de custo e limite de gasto no ponto único de envio', () => {
  it('envio aceito grava o registro com a origem, o número e o template', async () => {
    const template = { ...input, origem: 'campanha' as const, templateCategoria: 'MARKETING', payload: { type: 'template' as const, templateName: 'promo', language: 'pt_BR', components: [] } }
    await sendOutbound(template as never)
    expect(mocks.guard).toHaveBeenCalledWith({ companyId: 'c1', whatsappNumberId: 'n1', origem: 'campanha', payload: 'template' })
    expect(mocks.recordSent).toHaveBeenCalledWith(expect.objectContaining({ companyId: 'c1', whatsappNumberId: 'n1', phoneNumberId: 'p1', providerMessageId: 'wamid.1', origem: 'campanha', templateCategoria: 'MARKETING', payload: { type: 'template', templateName: 'promo', language: 'pt_BR' } }))
  })

  it('limite atingido: não toca na Meta, não grava registro e devolve o código do limite (não repetível)', async () => {
    mocks.guard.mockResolvedValue({ allowed: false, code: 'WHATSAPP_SPEND_LIMIT', message: 'O limite mensal de gasto com WhatsApp da empresa foi atingido.', retryable: false })
    expect(await sendOutbound(input)).toEqual({ status: 'failed', errorCode: 'WHATSAPP_SPEND_LIMIT', errorMessage: 'O limite mensal de gasto com WhatsApp da empresa foi atingido.', retryable: false })
    expect(mocks.sendViaMeta).not.toHaveBeenCalled()
    expect(mocks.recordSent).not.toHaveBeenCalled()
    expect(mocks.finishAttempt).toHaveBeenCalledWith('att1', expect.objectContaining({ status: 'failed', errorCode: 'WHATSAPP_SPEND_LIMIT' }))
  })

  it('recusa da Meta não grava registro de custo', async () => {
    mocks.sendViaMeta.mockResolvedValue({ status: 'failed', errorCode: 'X', errorMessage: 'x', retryable: false, failure: { code: 'X' } })
    await sendOutbound(input)
    expect(mocks.recordSent).not.toHaveBeenCalled()
  })
})

describe('sendOutbound pela Meta (canal da empresa)', () => {
  it('mede somente chamadas ao adaptador, incluindo recusas, sem repetir resultado da chave', async () => {
    runtime.zaturnoMetrics = new Metrics()
    try {
      await sendOutbound(input)
      mocks.beginAttempt.mockResolvedValueOnce({ kind: 'done', result: { status: 'sent', providerMessageId: 'wamid.1' } })
      await sendOutbound(input)
      mocks.sendViaMeta.mockResolvedValueOnce({ status: 'failed', errorCode: 'X', errorMessage: 'recusada', retryable: false })
      await sendOutbound({ ...input, idempotencyKey: 'k2' })
      const text = runtime.zaturnoMetrics.render()
      expect(text).toContain('zaturno_operations_total{operation="whatsapp_meta",outcome="success"} 1\n')
      expect(text).toContain('zaturno_operations_total{operation="whatsapp_meta",outcome="error"} 1\n')
      expect(text).not.toMatch(/wamid|recusada|5541999990000|Olá/)
    } finally {
      delete runtime.zaturnoMetrics
    }
  })

  it('sem empresa ou sem número cadastrado: falha definitiva "não configurado", sem tocar na Meta', async () => {
    expect(await sendOutbound({ ...input, companyId: undefined })).toEqual(NOT_CONFIGURED)
    mocks.loadNumber.mockResolvedValue(null)
    expect(await sendOutbound(input)).toEqual(NOT_CONFIGURED)
    expect(mocks.sendViaMeta).not.toHaveBeenCalled()
  })

  it('ZC-37: sem número informado → não configurado; número desativado → WHATSAPP_NUMBER_INACTIVE, sem tocar na Meta', async () => {
    expect(await sendOutbound({ ...input, whatsappNumberId: null })).toEqual(NOT_CONFIGURED)
    expect(mocks.loadNumber).not.toHaveBeenCalled()
    mocks.loadNumber.mockResolvedValue({ ...NUMBER, ativo: false })
    expect(await sendOutbound(input)).toEqual({ status: 'failed', errorCode: 'WHATSAPP_NUMBER_INACTIVE', errorMessage: 'O número de WhatsApp escolhido está desativado.', retryable: false })
    expect(mocks.beginAttempt).not.toHaveBeenCalled()
    expect(mocks.sendViaMeta).not.toHaveBeenCalled()
  })

  it('envia com o número da empresa (destino só com dígitos) e grava o resultado da chave', async () => {
    expect(await sendOutbound(input)).toEqual({ status: 'sent', providerMessageId: 'wamid.1', chamadaEm: null, aceitoEm: expect.any(Date) })
    // O número é o informado, filtrado pela empresa, e entra na chave de idempotência.
    expect(mocks.loadNumber).toHaveBeenCalledWith('c1', 'n1')
    expect(mocks.beginAttempt).toHaveBeenCalledWith(expect.objectContaining({ companyId: 'c1', idempotencyKey: 'k1', to: '5541999990000', phoneNumberId: 'p1', wabaId: 'w1', numberId: 'n1' }))
    expect(mocks.sendViaMeta).toHaveBeenCalledWith(NUMBER, '5541999990000', input.payload)
    expect(mocks.finishAttempt).toHaveBeenCalledWith('att1', { status: 'sent', providerMessageId: 'wamid.1', chamadaEm: null, aceitoEm: expect.any(Date) })
  })

  it('mesma chave já concluída: devolve o resultado guardado e não envia de novo', async () => {
    mocks.beginAttempt.mockResolvedValue({ kind: 'done', result: { status: 'sent', providerMessageId: 'wamid.old' } })
    expect(await sendOutbound(input)).toEqual({ status: 'sent', providerMessageId: 'wamid.old', chamadaEm: null, aceitoEm: null })
    expect(mocks.sendViaMeta).not.toHaveBeenCalled()
  })

  it('ZC-90: os horários do canal (saída do POST e logo depois do aceite) vão com o resultado da chave e voltam na retomada', async () => {
    const order: string[] = []
    const chamadaEm = new Date(Date.now() - 50)
    mocks.sendViaMeta.mockImplementationOnce(async () => (order.push('meta'), { status: 'sent', providerMessageId: 'wamid.t', dispatchedAt: chamadaEm }))
    mocks.recordSent.mockImplementationOnce(async () => void order.push('custo'))
    const sent = await sendOutbound(input)
    expect(sent).toMatchObject({ status: 'sent', providerMessageId: 'wamid.t', chamadaEm })
    const { aceitoEm } = sent as { aceitoEm: Date }
    expect(aceitoEm.getTime()).toBeGreaterThanOrEqual(chamadaEm.getTime())
    expect(order).toEqual(['meta', 'custo'])
    expect(mocks.finishAttempt).toHaveBeenCalledWith('att1', { status: 'sent', providerMessageId: 'wamid.t', chamadaEm, aceitoEm })
    // A mesma chave depois: os horários ORIGINAIS, não os da retomada.
    mocks.beginAttempt.mockResolvedValue({ kind: 'done', result: { status: 'sent', providerMessageId: 'wamid.t', chamadaEm, aceitoEm } })
    expect(await sendOutbound(input)).toEqual({ status: 'sent', providerMessageId: 'wamid.t', chamadaEm, aceitoEm })
  })

  it('ZC-90 F23: sem o horário de saída do adaptador, não usa o relógio de antes da chamada (vale só o aceite)', async () => {
    mocks.sendViaMeta.mockResolvedValueOnce({ status: 'sent', providerMessageId: 'wamid.s' })
    expect(await sendOutbound(input)).toMatchObject({ status: 'sent', chamadaEm: null, aceitoEm: expect.any(Date) })
  })

  it('chave em andamento é repetível; chave com outro conteúdo é conflito definitivo', async () => {
    mocks.beginAttempt.mockResolvedValue({ kind: 'in_progress' })
    expect(await sendOutbound(input)).toMatchObject({ status: 'failed', errorCode: 'REQUEST_IN_PROGRESS', retryable: true })
    mocks.beginAttempt.mockResolvedValue({ kind: 'conflict' })
    expect(await sendOutbound(input)).toMatchObject({ status: 'failed', errorCode: 'IDEMPOTENCY_CONFLICT', retryable: false })
    expect(mocks.sendViaMeta).not.toHaveBeenCalled()
  })

  it('token recusado (190): falha definitiva e o número passa a "credenciais inválidas"', async () => {
    mocks.sendViaMeta.mockResolvedValue({ status: 'failed', errorCode: 'CREDENTIALS_INVALID', errorMessage: 'Token inválido (Meta 190)', retryable: false, failure: { code: 'CREDENTIALS_INVALID', metaCode: 190 } })
    expect(await sendOutbound(input)).toEqual({ status: 'failed', errorCode: 'CREDENTIALS_INVALID', errorMessage: 'Token inválido (Meta 190)', retryable: false })
    expect(mocks.finishAttempt).toHaveBeenCalledWith('att1', expect.objectContaining({ status: 'failed', metaCode: 190 }))
    expect(mocks.setNumberStatus).toHaveBeenCalledWith('n1', 'c1', 'credenciais_invalidas', 'Token inválido (Meta 190)')
  })

  it('Meta aceitou mas a gravação do resultado falhou: continua "enviado" (não abre reenvio duplicado)', async () => {
    mocks.finishAttempt.mockRejectedValueOnce(new Error('Mongo fora'))
    expect(await sendOutbound(input)).toMatchObject({ status: 'sent', providerMessageId: 'wamid.1' })
  })

  it('resultado incerto (tempo limite) fica definitivo para a chave: falha não repetível', async () => {
    mocks.sendViaMeta.mockResolvedValue({ status: 'failed', errorCode: 'SEND_OUTCOME_UNKNOWN', errorMessage: 'A Meta não confirmou o envio a tempo', retryable: false, failure: { code: 'SEND_OUTCOME_UNKNOWN' } })
    expect(await sendOutbound(input)).toMatchObject({ status: 'failed', errorCode: 'SEND_OUTCOME_UNKNOWN', retryable: false })
    expect(mocks.finishAttempt).toHaveBeenCalledWith('att1', expect.objectContaining({ status: 'failed', retryable: false }))
  })

  it('erro inesperado nunca lança: falha repetível', async () => {
    mocks.sendViaMeta.mockRejectedValue(new Error('boom'))
    expect(await sendOutbound(input)).toMatchObject({ status: 'failed', errorCode: 'CHANNEL_UNAVAILABLE', retryable: true })
  })
})
