import { describe, it, expect, vi, afterEach } from 'vitest'
import { Types } from 'mongoose'
import { serializeStage, validId, validTime } from '@/features/marketing/conversions/destinations/meta-conversion-leads/payload'
import { postStage } from '@/features/marketing/conversions/destinations/meta-conversion-leads/graph-client'
import { checkSequence } from '@/features/marketing/conversions/destinations/meta-conversion-leads/sequence'
import { metaQueues } from '@/features/marketing/conversions/services/meta-queues'
import { modeFor } from '@/features/marketing/conversions/destinations/meta-whatsapp/mapping'
import { stagesOf, stageIndex } from '@/features/marketing/conversions/destinations/meta-conversion-leads/mapping'
import { connectionUpdateSchema } from '@/features/marketing/conversions/destinations/meta-conversion-leads/schemas'
import { occurrenceIdentity } from '@/features/marketing/conversions/utils/occurrence-identity'
import type { LeadConnection } from '@/lib/db/models/MarketingMetaConversionLeadsConnection'
import { Metrics, runtime, observeStageAttempt, observeStageMark } from '@/lib/analytics/metrics'
const at = new Date(1700000000000),
  id = '98765432109876543',
  body = serializeStage('QualifiedLead', at, id)
afterEach(() => {
  vi.unstubAllGlobals()
  delete runtime.zaturnoMetrics
})
describe('Conversion Leads · contrato de saída', () => {
  it('envia o inteiro original, horário e só os campos permitidos', async () => {
    const send = vi.fn().mockResolvedValue(Response.json({ events_received: 1 }))
    vi.stubGlobal('fetch', send)
    expect(await postStage('12345', 'token', body, at)).toEqual({ tipo: 'aceito' })
    expect(send).toHaveBeenCalledWith(expect.stringMatching(/v27\.0\/12345\/events$/), expect.objectContaining({ method: 'POST', body }))
    expect(body).toBe(
      '{"data":[{"event_name":"QualifiedLead","event_time":1700000000,"action_source":"system_generated","custom_data":{"event_source":"crm","lead_event_source":"Zaturno CRM"},"user_data":{"lead_id":98765432109876543}}]}',
    )
    expect(JSON.parse(serializeStage('Lead', at, id, 'TEST1')).test_event_code).toBe('TEST1')
  })
  it.each(['', null, Number(id), '12345678901234', '123456789012345678', '1.2E15', '000000000000000'])('recusa identificador inválido %s', (value) =>
    expect(validId(value)).toBe(false),
  )
  it('compara segundos inteiros e encerra a janela sem alterar o fato', () => {
    const generated = new Date(+at - 1000)
    expect(validTime(at, new Date(+at + 999), new Date(+at + 2000))).toBe(false)
    expect(validTime(generated, at, new Date(+at + 604799999))).toBe(true)
    expect(validTime(generated, at, new Date(+at + 604800000))).toBe(false)
    expect(validTime(generated, at, generated)).toBe(false)
  })
  it.each([
    [200, {}, 'incerto'],
    [200, { events_received: 0 }, 'incerto'],
    [200, { events_received: 2 }, 'incerto'],
    [500, {}, 'incerto'],
    [429, {}, 'repetir'],
    [403, {}, 'suspenso'],
    [400, { error: { code: 190 } }, 'suspenso'],
    [400, {}, 'recusado'],
  ] as const)('classifica %i %j', async (status, data, tipo) => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json(data, { status, headers: { 'retry-after': '20' } })))
    const result = await postStage('12345', 'token', body)
    expect(result.tipo).toBe(tipo)
    if (status === 429) expect(result).toMatchObject({ esperarMs: 20000 })
  })
  it.each([
    ['ENOTFOUND', 'repetir'],
    ['ETIMEDOUT', 'incerto'],
  ])('trata %s', async (code, tipo) => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('indisponível', { cause: { code } })))
    expect((await postStage('12345', 'token', body)).tipo).toBe(tipo)
  })
  it('separa o teste das métricas comerciais', async () => {
    const metrics = (runtime.zaturnoMetrics = new Metrics())
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({ events_received: 1 })))
    await postStage('12345', 'token', serializeStage('Lead', at, id, 'TEST1'))
    observeStageAttempt('simulacao', 'simulado')
    expect(metrics.render()).toContain('zaturno_ads_conversion_leads_aceitos_total 0')
    expect(metrics.render()).toContain('zaturno_ads_conversion_leads_http_total{modo="teste",resultado="aceito"} 1')
    observeStageMark('elegivel')
    observeStageMark('aceito')
    expect(metrics.render()).toContain('zaturno_ads_conversion_leads_aceitos_total 1')
    expect(metrics.render()).not.toContain(id)
  })
})
describe('Etapas', () => {
  const eventoId = String(new Types.ObjectId()),
    f = String(new Types.ObjectId())
  const config = { nome: 'CRM', datasetId: '12345', formularios: [f], etapas: [{ eventoId, nome: 'Lead' }], revisao: 1 }
  const options = { formularios: [{ id: f, nome: 'Form' }], eventos: [{ id: eventoId, nome: 'Inicial', acontecimento: 'criacao_lead' as const, referencia: null }] }
  it('edição não permite segredo ou destino repetido', () => {
    expect(connectionUpdateSchema.safeParse(config).success).toBe(true)
    for (const extra of [{ credencial: 'x' }, { formularios: [f, f] }, { etapas: [...config.etapas, ...config.etapas] }])
      expect(connectionUpdateSchema.safeParse({ ...config, ...extra }).success).toBe(false)
  })
  it('exige formulário habilitado e criação inicial e respeita a vigência', () => {
    expect(stagesOf(config, { ...options, formularios: [] })).toBeNull()
    expect(stagesOf(config, { ...options, eventos: [{ ...options.eventos[0]!, acontecimento: 'venda' }] })).toBeNull()
    const conn = { inicio: at, etapas: stagesOf(config, options) } as LeadConnection
    const fact = {
      ocorridaEm: at,
      acontecimento: 'criacao_lead' as const,
      referencia: null,
      eventos: [{ definitionId: new Types.ObjectId(eventoId), versao: 1, nome: 'Inicial' }],
    }
    expect(stageIndex(conn, fact)).toBe(0)
    expect(stageIndex(conn, { ...fact, ocorridaEm: new Date(+at - 1) })).toBe(-1)
  })
  it('preserva uma ocorrência por submissão inclusive na mescla', () => {
    const key = (leadId: string, referencia: string) => occurrenceIdentity({ acontecimento: 'criacao_lead', leadId, referencia })
    expect(key('a', 'meta-lead:1')).toBe(key('b', 'meta-lead:1'))
    expect(key('a', 'meta-lead:1')).not.toBe(key('a', 'meta-lead:2'))
  })
  it('separa sites, WhatsApp e formulários, inclusive entregas anteriores à gravação do canal', () => {
    expect(metaQueues.web.canal).toBe('meta_web')
    expect(metaQueues.whatsapp).toMatchObject({ canal: { $in: ['meta_whatsapp', null] }, formularioMeta: null })
    expect(metaQueues.forms).toMatchObject({ canal: { $in: ['meta_conversion_leads', null] }, 'formularioMeta.ordem': { $type: 'number' } })
  })
  it('não transmite qualificação nem venda após ativar um destino que só simulou a entrada', () => {
    const before = new Date(+at - 1000)
    expect(modeFor({ modo: 'simulacao', ativadaEm: null }, before)).toBe('simulacao')
    const active = { modo: 'transmissao', ativadaEm: at } as const
    expect(modeFor(active, before)).toBeNull()
    for (const ordem of [1, 2]) {
      const em = new Date(+at + ordem * 1000)
      expect(modeFor(active, em)).toBe('transmissao')
      expect(checkSequence(ordem, em, [], false)).toBe('estagio_inicial_ausente')
      expect(checkSequence(ordem, em, [{ ordem: 0, em: at, situacao: 'aceito' }], false)).toBeNull()
    }
    expect(checkSequence(2, at, [{ ordem: 1, em: before, situacao: 'aceito' }], false)).toBe('estagio_inicial_ausente')
  })
  it.each(['pendente', 'aguardando', 'incerto', 'falha', 'simulado'])('não ultrapassa o estágio %s', (situacao) => {
    const row = { ordem: 0, em: new Date(+at - 1000), situacao }
    expect(checkSequence(2, at, [row], false)).toBe('estagio_anterior')
    expect(checkSequence(2, at, [{ ...row, situacao: 'aceito' }], false)).toBeNull()
    expect(checkSequence(0, at, [row], false)).toBe('estagio_ordem')
    expect(checkSequence(2, at, [{ ...row, em: new Date(+at + 1) }], false)).toBe('estagio_ordem')
  })
})
