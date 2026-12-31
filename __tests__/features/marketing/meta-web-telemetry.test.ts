import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { Metrics, observeMetaFact, observeMetaWebAcceptance, observeMetaWebAttempt, observeMetaWebFact, observeMetaWebFailure, observeMetaWebHttp, observeMetaWebImpediments, observeMetaWebSharedKey, runtime } from '@/lib/analytics/metrics'

/** Telemetria da Meta Ads (ZC-99): própria, com categorias fixas, e coleta que nunca interrompe. */

const PREFIX = 'zaturno_ads_meta_web'
const happened = () => new Date(Date.now() - 90_000)
const render = () => runtime.zaturnoMetrics!.render()

beforeEach(() => {
  runtime.zaturnoMetrics = new Metrics()
})
afterEach(() => {
  delete runtime.zaturnoMetrics
})

describe('telemetria', () => {
  it('conta resultado, aceite e atraso sem misturar com a Meta Ads — WhatsApp', () => {
    observeMetaWebFact('aceito', happened(), 1)
    observeMetaWebAcceptance()
    expect(render()).toContain(`${PREFIX}_fatos_total{resultado="aceito"} 1\n`)
    expect(render()).toContain(`${PREFIX}_aceitos_total 1\n`)
    expect(render()).toContain(`${PREFIX}_atraso_seconds_bucket{le="120"} 1\n`)
    expect(render()).toMatch(/ads_meta_web",outcome="success"\} 1/)
    expect(render()).not.toContain('zaturno_ads_meta_whatsapp_fatos_total{')
    observeMetaFact('aceito', happened(), 1)
    expect(render()).toContain(`${PREFIX}_fatos_total{resultado="aceito"} 1\n`)
  })

  it('aguardar o canal não conclui; sem duração conhecida, só o resultado conta', () => {
    observeMetaWebFact('aguardando', happened(), 1)
    expect(render()).not.toContain(`${PREFIX}_fatos_total{`)
    observeMetaWebFact('incerto', happened(), null)
    expect(render()).toContain(`${PREFIX}_fatos_total{resultado="incerto"} 1\n`)
    expect(render()).not.toMatch(/ads_meta_web",outcome="error"\} 1/)
  })

  it('separa modos, chamadas, sinais ausentes e chave comum', () => {
    observeMetaWebAttempt('simulacao', 'simulado')
    observeMetaWebAttempt('validacao_externa', 'validado')
    observeMetaWebHttp('incerto')
    observeMetaWebSharedKey('presente')
    observeMetaWebImpediments(['pixel_sem_chave', 'pagina_ausente'])
    for (const series of ['tentativas_total{modo="simulacao",resultado="simulado"}', 'tentativas_total{modo="validacao_externa",resultado="aceito"}', 'http_total{resultado="incerto"}', 'chave_comum_total{situacao="presente"}', 'chave_comum_total{situacao="ausente"}', 'sinais_ausentes_total{categoria="pagina"}']) expect(render()).toContain(`${PREFIX}_${series} 1\n`)
  })

  it('motivo fora da lista não vira categoria', () => {
    observeMetaWebFailure('recusado')
    observeMetaWebFailure('Maria Souza')
    expect(render()).toContain(`${PREFIX}_falhas_total{categoria="recusado"} 1\n`)
    expect(render()).not.toContain('Maria')
  })

  it('coleta desligada ou com defeito não interrompe', () => {
    runtime.zaturnoMetrics = { countWeb: () => { throw new Error('defeito') } } as never
    expect(() => observeMetaWebFact('aceito', happened(), 1)).not.toThrow()
    delete runtime.zaturnoMetrics
    expect(() => observeMetaWebHttp('aceito')).not.toThrow()
  })
})
