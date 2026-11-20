import { describe, expect, it } from 'vitest'
import { Campaign } from '@/lib/db/models/Campaign'
import { segmentOf } from '@/features/campaigns/services/campaign-dto'

/** O filtro "Cotação não fechada" precisa sobreviver à gravação e à leitura da campanha (GO-DEV-968). */

const stored = (cotacaoNaoFechada: unknown) => new Campaign({ companyId: '64b00000000000000000c001', codigo: 'CAM-1', nome: 'Teste', segmento: { filiais: 'todas', filtros: { cotacaoNaoFechada } } })

describe('persistência do filtro "Cotação não fechada" na campanha', () => {
  it('os recortes são gravados e lidos de volta iguais', () => {
    const filtro = { periodo: { atalho: 'ultimos_90_dias' }, situacoes: ['perdida'], motivos: ['preco'], productIds: ['64b00000000000000000e001'], valor: { de: 10000, ate: null } }
    const doc = stored(filtro).toObject()
    expect(doc.segmento.filtros.cotacaoNaoFechada).toEqual(filtro)
    expect(segmentOf(doc).filtros.cotacaoNaoFechada).toEqual(filtro)
  })

  it('o período por atalho continua relativo na campanha gravada (as datas não são fixadas)', () => {
    const doc = stored({ periodo: { atalho: 'ultimos_30_dias' } }).toObject()
    expect(segmentOf(doc).filtros.cotacaoNaoFechada?.periodo).toEqual({ atalho: 'ultimos_30_dias' })
  })

  it('ligado sem recortes não vira filtro desligado: o objeto vazio é gravado como { periodo: null }', () => {
    const doc = stored({}).toObject()
    expect(doc.segmento.filtros.cotacaoNaoFechada).toEqual({ periodo: null })
    expect(segmentOf(doc).filtros.cotacaoNaoFechada).toEqual({ periodo: null })
  })

  it('desligado (nulo) e campanha antiga (sem o campo) leem como sem filtro; dado gravado inválido é descartado', () => {
    expect(segmentOf(stored(null).toObject()).filtros.cotacaoNaoFechada).toBeUndefined()
    expect(segmentOf(new Campaign({ companyId: '64b00000000000000000c001', codigo: 'CAM-2', nome: 'Antiga' }).toObject()).filtros.cotacaoNaoFechada).toBeUndefined()
    expect(segmentOf(stored({ situacoes: ['aceita'] }).toObject()).filtros.cotacaoNaoFechada).toBeUndefined()
  })
})
