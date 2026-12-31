import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { Metrics, observeMetaAcceptance, observeMetaAttempt, observeMetaBlocks, observeMetaFact, observeMetaHttp, runtime } from '@/lib/analytics/metrics'

/** Telemetria da Meta Ads — WhatsApp (ZC-100): categorias fixas, sem identificadores, e coleta que nunca interrompe. */

const PREFIX = 'zaturno_ads_meta_whatsapp'
const happened = () => new Date(Date.now() - 90_000)
const render = () => runtime.zaturnoMetrics!.render()

beforeEach(() => {
  runtime.zaturnoMetrics = new Metrics()
})
afterEach(() => {
  delete runtime.zaturnoMetrics
})

describe('telemetria', () => {
  it('conta o marco com o resultado da operação e o atraso', () => {
    observeMetaFact('aceito', happened(), 1)
    observeMetaFact('incerto', happened(), 1)
    expect(render()).toContain(`${PREFIX}_fatos_total{resultado="aceito"} 1\n`)
    expect(render()).toContain(`${PREFIX}_atraso_seconds_bucket{le="60"} 0\n`)
    expect(render()).toContain(`${PREFIX}_atraso_seconds_bucket{le="120"} 2\n`)
    expect(render()).toMatch(/ads_meta_whatsapp",outcome="success"\} 1/)
  })

  it('o aceite é contado à parte do marco, que pode ter sido bloqueado antes', () => {
    observeMetaFact('bloqueado', happened(), 1)
    observeMetaAcceptance()
    expect(render()).toContain(`${PREFIX}_fatos_total{resultado="bloqueado"} 1\n`)
    expect(render()).toContain(`${PREFIX}_aceitos_total 1\n`)
  })

  it('sem duração conhecida, o marco conta e o histograma de duração não', () => {
    observeMetaFact('incerto', happened(), null)
    expect(render()).toContain(`${PREFIX}_fatos_total{resultado="incerto"} 1\n`)
    expect(render()).not.toMatch(/ads_meta_whatsapp",outcome="error"\} 1/)
  })

  it('aguardar comprovação não conta como marco concluído', () => {
    observeMetaFact('aguardando', happened(), 1)
    expect(render()).not.toContain(`${PREFIX}_fatos_total{`)
    expect(render()).toContain(`${PREFIX}_atraso_seconds_count 0\n`)
  })

  it('separa simulação, teste e transmissão, e as chamadas HTTP', () => {
    observeMetaAttempt('simulacao', 'simulado')
    observeMetaAttempt('validacao_externa', 'validado')
    observeMetaAttempt('transmissao', 'pendente')
    observeMetaHttp('incerto')
    for (const series of ['modo="simulacao",resultado="simulado"', 'modo="validacao_externa",resultado="aceito"', 'modo="transmissao",resultado="falha"']) expect(render()).toContain(`${PREFIX}_tentativas_total{${series}} 1\n`)
    expect(render()).toContain(`${PREFIX}_http_total{resultado="incerto"} 1\n`)
  })

  it('agrupa os impedimentos por categoria, uma vez cada', () => {
    observeMetaBlocks(['conta_divergente', 'numero_divergente', 'sem_comprovacao'])
    expect(render()).toContain(`${PREFIX}_bloqueios_total{categoria="vinculo"} 1\n`)
    expect(render()).toContain(`${PREFIX}_bloqueios_total{categoria="comprovacao"} 1\n`)
  })

  it('coleta desligada ou com defeito não interrompe', () => {
    runtime.zaturnoMetrics = { countMeta: () => { throw new Error('defeito') } } as never
    expect(() => observeMetaFact('aceito', happened(), 1)).not.toThrow()
    delete runtime.zaturnoMetrics
    expect(() => observeMetaHttp('aceito')).not.toThrow()
  })
})
