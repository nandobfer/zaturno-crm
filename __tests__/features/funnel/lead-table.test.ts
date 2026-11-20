import { describe, expect, it } from 'vitest'
import {
  compareSortValues,
  DEFAULT_VISIBLE_COLUMNS,
  idleBucketRange,
  idleDays,
  matchesQuoteFilter,
  nextTableSort,
  parseTableSort,
  quoteValidity,
  sanitizeVisibleColumns,
} from '@/features/funnel/utils/lead-table'
import { pageWindow, rangeLabel } from '@/components/ui/list-pagination'

const NOW = new Date('2026-10-20T12:00:00Z')
const daysAgo = (days: number) => new Date(NOW.getTime() - days * 86_400_000)

describe('dias parado', () => {
  it('conta dias inteiros desde a última mudança de etapa', () => {
    expect(idleDays(daysAgo(0.5), NOW)).toBe(0)
    expect(idleDays(daysAgo(3.9), NOW)).toBe(3)
    expect(idleDays(daysAgo(31), NOW)).toBe(31)
  })

  it('cada faixa vira um intervalo de ultimaMovimentacaoEm coerente com idleDays', () => {
    const inRange = (bucket: Parameters<typeof idleBucketRange>[0], date: Date) => {
      const range = idleBucketRange(bucket, NOW)
      return (!range.$gt || date > range.$gt) && (!range.$lte || date <= range.$lte)
    }
    expect(inRange('ate3', daysAgo(3.5))).toBe(true)
    expect(inRange('ate3', daysAgo(4))).toBe(false)
    expect(inRange('4a7', daysAgo(4))).toBe(true)
    expect(inRange('4a7', daysAgo(8))).toBe(false)
    expect(inRange('mais30', daysAgo(30.5))).toBe(false)
    expect(inRange('mais30', daysAgo(31))).toBe(true)
    expect(inRange('mais30', daysAgo(400))).toBe(true)
  })
})

describe('validade da cotação', () => {
  it('usa o prazo do último envio; sem prazo, o fim da oferta; sem nenhum, sem validade', () => {
    expect(quoteValidity({ envioValidaAte: daysAgo(-10), ofertaFim: daysAgo(-1) }, NOW)).toMatchObject({ origem: 'envio', situacao: 'valida' })
    expect(quoteValidity({ envioValidaAte: null, ofertaFim: daysAgo(-2) }, NOW)).toMatchObject({ origem: 'oferta', situacao: 'vencendo' })
    expect(quoteValidity({ envioValidaAte: daysAgo(1), ofertaFim: null }, NOW)).toMatchObject({ situacao: 'vencida' })
    expect(quoteValidity({ envioValidaAte: null, ofertaFim: null }, NOW)).toEqual({ validaAte: null, origem: null, situacao: null })
  })

  it('filtro de cotação: com, sem, vencendo e vencida (sem validade não entra em vencendo/vencida)', () => {
    expect(matchesQuoteFilter('com', { situacao: null })).toBe(true)
    expect(matchesQuoteFilter('sem', null)).toBe(true)
    expect(matchesQuoteFilter('sem', { situacao: 'valida' })).toBe(false)
    expect(matchesQuoteFilter('vencendo', { situacao: 'vencendo' })).toBe(true)
    expect(matchesQuoteFilter('vencida', { situacao: null })).toBe(false)
  })
})

describe('ordenação pelo cabeçalho', () => {
  it('primeiro clique é crescente; clicar de novo inverte; outra coluna volta a crescente', () => {
    const first = nextTableSort(null, 'diasParado')
    expect(first).toEqual({ coluna: 'diasParado', direcao: 'asc' })
    expect(nextTableSort(first, 'diasParado')).toEqual({ coluna: 'diasParado', direcao: 'desc' })
    expect(nextTableSort({ coluna: 'diasParado', direcao: 'desc' }, 'cliente')).toEqual({ coluna: 'cliente', direcao: 'asc' })
  })

  it('lê a ordenação do endereço e recusa colunas inválidas (inclusive as do Bolsão, em desenvolvimento)', () => {
    expect(parseTableSort('campo:limite_credito:desc')).toEqual({ coluna: 'campo:limite_credito', direcao: 'desc' })
    expect(parseTableSort('acoes:asc')).toBeNull()
    expect(parseTableSort('bolsaoMotivo:asc')).toBeNull()
    expect(parseTableSort('diasParado:up')).toBeNull()
  })

  it('valores vazios ficam sempre por último', () => {
    const values = [3, null, 1]
    expect([...values].sort((a, b) => compareSortValues(a, b, 'asc'))).toEqual([1, 3, null])
    expect([...values].sort((a, b) => compareSortValues(a, b, 'desc'))).toEqual([3, 1, null])
  })
})

describe('colunas guardadas', () => {
  it('Cliente e Etapa sempre aparecem; campos removidos e colunas do Bolsão saem', () => {
    expect(sanitizeVisibleColumns(['janela', 'campo:limite_credito', 'campo:apagado', 'bolsaoMotivo'], ['limite_credito'])).toEqual(['cliente', 'etapa', 'janela', 'campo:limite_credito'])
  })

  it('sem escolha guardada: as colunas padrão, sem as do Bolsão', () => {
    const columns = sanitizeVisibleColumns(null, [])
    expect(columns).toEqual(DEFAULT_VISIBLE_COLUMNS)
    expect(columns).not.toContain('bolsaoDesde')
  })
})

describe('paginação', () => {
  it('rodapé "1–50 de 1.240" e números de página com reticências', () => {
    expect(rangeLabel(1, 50, 1240)).toBe('1–50 de 1.240')
    expect(rangeLabel(25, 50, 1240)).toBe('1.201–1.240 de 1.240')
    expect(pageWindow(1, 25)).toEqual([1, 2, null, 25])
    expect(pageWindow(10, 25)).toEqual([1, null, 9, 10, 11, null, 25])
  })
})
