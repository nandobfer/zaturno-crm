import { describe, expect, it } from 'vitest'
import { evaluateAudience, type AudienceClient } from '@/features/campaigns/utils/audience'

const client = (id: string, over: Partial<AudienceClient> = {}): AudienceClient => ({
  id, filialId: 'f1', cidade: 'Curitiba', uf: 'PR', optOut: false, contatos: [{ id: `ct-${id}`, whatsappValido: true }], etapa: null, interesse: null, campanhas: [],
  situacaoCompra: 'ativo', frequencia12m: null, frequencia24m: null, ...over,
})

describe('público e régua de exclusão (FR-052)', () => {
  it('conta cada cliente só no primeiro motivo, na ordem filiais → filtros → WhatsApp → opt-out', () => {
    const clients = [
      client('ok'),
      client('fora-filial', { filialId: 'f2', optOut: true, contatos: [] }),
      client('fora-filtro', { uf: 'SP', optOut: true }),
      client('sem-whats', { contatos: [{ id: 'x', whatsappValido: false }], optOut: true }),
      client('opt', { optOut: true }),
    ]
    const result = evaluateAudience(clients, { filiais: ['f1'], filtros: { ufs: ['PR'] } })
    expect(result.exclusoes).toEqual({ foraFiliais: 1, foraLista: 0, foraFiltros: 1, semWhatsapp: 1, optOut: 1, tiradosMao: 0 })
    expect(result.clientes).toBe(1)
    expect(result.incluidos.map((c) => c.id)).toEqual(['ok'])
  })

  it('opt-out é sempre excluído, mesmo com "todas as filiais" e sem filtros', () => {
    const result = evaluateAudience([client('a', { optOut: true }), client('b')], { filiais: 'todas', filtros: {} })
    expect(result.clientes).toBe(1)
    expect(result.exclusoes.optOut).toBe(1)
  })

  it('cliente sem filial (empresa sem filiais) só entra em segmento de "todas as filiais"', () => {
    const semFilial = client('sem-filial', { filialId: null })
    expect(evaluateAudience([semFilial], { filiais: 'todas', filtros: {} }).clientes).toBe(1)
    expect(evaluateAudience([semFilial], { filiais: ['f1'], filtros: {} }).exclusoes.foraFiliais).toBe(1)
  })

  it('conta contatos com WhatsApp válido dos clientes incluídos', () => {
    const result = evaluateAudience(
      [client('a', { contatos: [{ id: '1', whatsappValido: true }, { id: '2', whatsappValido: true }, { id: '3', whatsappValido: false }] })],
      { filiais: 'todas', filtros: {} },
    )
    expect(result).toMatchObject({ clientes: 1, contatos: 2 })
  })

  it('filtros de etapa, interesse mínimo, cidade (sem acento) e campanha anterior', () => {
    const base = [
      client('lead4', { etapa: 'lead', interesse: 4, cidade: 'São Paulo', campanhas: ['cmp1'] }),
      client('lead2', { etapa: 'lead', interesse: 2, cidade: 'Sao Paulo', campanhas: ['cmp1'] }),
      client('sem', { etapa: null, cidade: 'Sao Paulo' }),
    ]
    const result = evaluateAudience(base, { filiais: 'todas', filtros: { etapas: ['lead'], interesseMin: 3, cidades: ['sao paulo'], campanhasAnteriores: ['cmp1'] } })
    expect(result.incluidos.map((c) => c.id)).toEqual(['lead4'])
    expect(result.exclusoes.foraFiltros).toBe(2)
  })

  it('situação de compra: várias opções ao mesmo tempo, pela situação calculada no cadastro', () => {
    const base = [client('ativo'), client('inativo', { situacaoCompra: 'inativo' }), client('sem', { situacaoCompra: 'sem_compra' }), client('risco', { situacaoCompra: 'em_risco' })]
    const result = evaluateAudience(base, { filiais: 'todas', filtros: { situacaoCompra: ['inativo', 'sem_compra'] } })
    expect(result.incluidos.map((c) => c.id)).toEqual(['inativo', 'sem'])
    expect(result.exclusoes.foraFiltros).toBe(2)
  })

  it('frequência média de compra: faixa no período escolhido; sem frequência = sem histórico suficiente', () => {
    const base = [
      client('a', { frequencia12m: 25, frequencia24m: 70 }),
      client('b', { frequencia12m: 45, frequencia24m: 40 }),
      client('c', { frequencia12m: null, frequencia24m: 200 }),
      client('d', { frequencia12m: 0, frequencia24m: null }),
    ]
    expect(evaluateAudience(base, { filiais: 'todas', filtros: { frequencia: { periodoMeses: 12, faixas: ['ate30', 'sem_historico'] } } }).incluidos.map((c) => c.id)).toEqual(['a', 'c', 'd'])
    expect(evaluateAudience(base, { filiais: 'todas', filtros: { frequencia: { periodoMeses: 24, faixas: ['31_60', '61_90'] } } }).incluidos.map((c) => c.id)).toEqual(['a', 'b'])
  })

  it('lista importada restringe o público; fora dela conta antes dos filtros, e opt-out/sem WhatsApp seguem fora', () => {
    const base = [client('na-lista'), client('fora', { uf: 'SP' }), client('opt', { optOut: true }), client('outra-filial', { filialId: 'f2' })]
    const result = evaluateAudience(base, { filiais: ['f1'], filtros: { ufs: ['PR'] }, lista: { clientIds: ['na-lista', 'opt', 'outra-filial'] } })
    expect(result.incluidos.map((c) => c.id)).toEqual(['na-lista'])
    expect(result.exclusoes).toEqual({ foraFiliais: 1, foraLista: 1, foraFiltros: 0, semWhatsapp: 0, optOut: 1, tiradosMao: 0 })
  })
})
