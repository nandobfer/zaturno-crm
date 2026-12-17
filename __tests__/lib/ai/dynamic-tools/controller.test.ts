import { describe, expect, it } from 'vitest'
import { createDynamicToolsController, dynamicToolsPromptBlock, type DynamicToolEntry, type LoadedTool } from '@/lib/ai/dynamic-tools'

/** Estado do turno das ferramentas sob demanda (ZC-88). */

const entry = (name: string, domain = 'clientes'): DynamicToolEntry => ({ name, title: name.replace(/_/g, ' '), summary: `Faz ${name}.`, domain, domainLabel: domain, risk: 'read' })
const entries = [entry('conta_resumo', 'geral'), ...Array.from({ length: 50 }, (_, index) => entry(`clientes_${index}`)), entry('agenda_criar', 'agenda')]
const config = { cap: 40, maxLoadsPerTurn: 24, searchLimit: 10, autoLoadOnSearch: 8 }
const make = (persisted: LoadedTool[] = [], extra: Partial<Parameters<typeof createDynamicToolsController>[0]> = {}) =>
  createDynamicToolsController({ entries, coreNames: ['conta_resumo', 'buscar', 'carregar'], persisted, config, now: () => new Date('2026-12-17T12:00:00Z'), ...extra })

describe('controlador das ferramentas sob demanda', () => {
  it('a primeira etapa só tem o núcleo; o carregado entra na etapa seguinte, depois do núcleo', () => {
    const ctl = make()
    expect(ctl.prepareStep()).toEqual({ activeTools: ['conta_resumo', 'buscar', 'carregar'], toolOrder: ['conta_resumo', 'buscar', 'carregar'] })
    ctl.load(['agenda_criar'])
    expect(ctl.prepareStep().activeTools).toEqual(['conta_resumo', 'buscar', 'carregar', 'agenda_criar'])
  })

  it('a lista só cresce dentro do turno e mantém a ordem de carga', () => {
    const ctl = make()
    ctl.load(['clientes_2'])
    ctl.load(['clientes_1'])
    ctl.load(['clientes_2'])
    expect(ctl.activeNames()).toEqual(['conta_resumo', 'buscar', 'carregar', 'clientes_2', 'clientes_1'])
  })

  it('nome inexistente e nome fora das permitidas recebem o mesmo tratamento', () => {
    const ctl = make()
    const result = ctl.load(['nao_existe', 'clientes_excluir_sem_permissao', 'clientes_3'])
    expect(result).toEqual({ loaded: ['clientes_3'], unavailable: ['nao_existe', 'clientes_excluir_sem_permissao'], limitReached: false })
  })

  it('a busca ativa os primeiros resultados (até o automático) e conta a busca', () => {
    const ctl = make()
    const result = ctl.search({ consulta: 'clientes' })
    expect(result.found).toHaveLength(10)
    expect(result.loaded).toHaveLength(8)
    expect(ctl.metrics()).toMatchObject({ buscas: 1, carregadasNoTurno: 8 })
  })

  it('limite de cargas por turno', () => {
    const ctl = make([], { config: { ...config, maxLoadsPerTurn: 2 } })
    const result = ctl.load(['clientes_1', 'clientes_2', 'clientes_3'])
    expect(result.limitReached).toBe(true)
    expect(ctl.activeNames()).toHaveLength(5)
  })

  it('o persistido é revalidado: o que saiu das permitidas não volta', () => {
    const ctl = make([{ name: 'clientes_1', lastUsedAt: new Date('2026-12-01') }, { name: 'retirada', lastUsedAt: new Date('2026-12-01') }])
    expect(ctl.prepareStep().activeTools).toEqual(['conta_resumo', 'buscar', 'carregar', 'clientes_1'])
    expect(ctl.metrics()).toMatchObject({ carregadasNoInicio: 1, descartadasNaRevalidacao: 1 })
  })

  it('snapshot aplica o teto pelo LRU, poupando o que foi usado no turno', () => {
    const persisted = Array.from({ length: 40 }, (_, index) => ({ name: `clientes_${index}`, lastUsedAt: new Date(Date.UTC(2026, 10, 1 + index)) }))
    const ctl = make(persisted)
    ctl.onToolCalled('clientes_0')
    ctl.load(['agenda_criar'])
    const saved = ctl.snapshot().map((item) => item.name)
    expect(saved).toHaveLength(40)
    expect(saved).toContain('clientes_0')
    expect(saved).toContain('agenda_criar')
    expect(saved).not.toContain('clientes_1')
    expect(saved.indexOf('clientes_0')).toBeLessThan(saved.indexOf('agenda_criar'))
  })

  it('pré-condição de ativação: recusada vira indisponível e não ativa na busca', () => {
    const ctl = make([], { canActivate: (name) => name !== 'clientes_1' })
    expect(ctl.load(['clientes_1']).unavailable).toEqual(['clientes_1'])
    ctl.search({ consulta: 'clientes 1' })
    expect(ctl.activeNames()).not.toContain('clientes_1')
  })

  it('métricas são só contagens', () => {
    const ctl = make()
    ctl.prepareStep()
    ctl.recordStepUsage(100)
    ctl.load(['clientes_1'])
    ctl.prepareStep()
    ctl.recordStepUsage(undefined)
    expect(ctl.metrics()).toEqual({ etapas: 2, ferramentasPorEtapa: [3, 4], tokensEntradaPorEtapa: [100, 0], carregadasNoInicio: 0, carregadasNoTurno: 1, buscas: 0, cargas: 1, descartadasNaRevalidacao: 0 })
  })

  it('o bloco de prompt lista domínios com quantidade e nenhum nome de ferramenta de domínio', () => {
    const block = dynamicToolsPromptBlock({ domains: [{ id: 'clientes', label: 'Clientes', summary: 'cadastro', count: 50 }, { id: 'vazio', label: 'Vazio', summary: 'x', count: 0 }], coreDescription: 'conta', searchTool: 'buscar', loadTool: 'carregar' })
    expect(block).toContain('- clientes — Clientes: cadastro (50)')
    expect(block).not.toContain('Vazio')
    expect(block).not.toContain('clientes_1')
  })
})
