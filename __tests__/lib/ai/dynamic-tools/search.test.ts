import { describe, expect, it } from 'vitest'
import { oneLineSummary, searchTools, type DynamicToolEntry } from '@/lib/ai/dynamic-tools'

/** Busca das ferramentas sob demanda (ZC-88): tolerante, por domínio, sem schema e com limite. */

const entries: DynamicToolEntry[] = [
  { name: 'clientes_listar', title: 'Listar clientes', summary: 'Lista os clientes da empresa.', domain: 'clientes', domainLabel: 'Clientes', risk: 'read' },
  { name: 'clientes_excluir', title: 'Excluir cliente', summary: 'Exclui um cliente.', domain: 'clientes', domainLabel: 'Clientes', risk: 'destructive' },
  { name: 'agenda_tarefa_criar', title: 'Criar tarefa', summary: 'Cria uma tarefa na agenda.', domain: 'agenda', domainLabel: 'Tarefas e Agenda', risk: 'write' },
  { name: 'campanhas_listar', title: 'Listar campanhas', summary: 'Lista as campanhas de WhatsApp.', domain: 'campanhas', domainLabel: 'Campanhas', risk: 'read' },
]

describe('busca de ferramentas', () => {
  it('tolera erro de digitação e acento', () => {
    expect(searchTools(entries, { consulta: 'clietes', limite: 5 })[0]!.name).toMatch(/^clientes_/)
    expect(searchTools(entries, { consulta: 'criar tarefa na agênda', limite: 5 })[0]!.name).toBe('agenda_tarefa_criar')
  })

  it('filtra por domínio; domínio fora das entradas devolve vazio', () => {
    const hits = searchTools(entries, { consulta: 'listar', dominio: 'campanhas', limite: 5 })
    expect(hits.map((hit) => hit.name)).toEqual(['campanhas_listar'])
    expect(searchTools(entries, { consulta: 'listar', dominio: 'configuracoes', limite: 5 })).toEqual([])
  })

  it('só procura nas entradas recebidas e nunca devolve schema', () => {
    const allowed = entries.filter((entry) => entry.name !== 'clientes_excluir')
    const hits = searchTools(allowed, { consulta: 'excluir cliente', limite: 5 })
    expect(hits.map((hit) => hit.name)).not.toContain('clientes_excluir')
    for (const hit of searchTools(entries, { consulta: 'cliente', limite: 5 })) expect(Object.keys(hit).sort()).toEqual(['name', 'risk', 'summary', 'title'])
  })

  it('acha por termo que só aparece depois da primeira frase da descrição, e devolve o resumo, não a descrição', () => {
    const pdf: DynamicToolEntry = { name: 'relatorio_pdf_gerar', title: 'Gerar relatório em PDF', summary: 'Gera um relatório em PDF.', description: 'Gera um relatório em PDF. Tipos: funil_mensal, classificador_oportunidades.', domain: 'relatorios', domainLabel: 'Relatórios', risk: 'read' }
    const hits = searchTools([...entries, pdf], { consulta: 'classificador_oportunidades', dominio: 'relatorios', limite: 5 })
    expect(hits).toEqual([{ name: 'relatorio_pdf_gerar', title: 'Gerar relatório em PDF', summary: 'Gera um relatório em PDF.', risk: 'read' }])
  })

  it('ZC-91: o domínio preferido sobe entre os que casaram, sem incluir quem não casou', () => {
    expect(searchTools(entries, { consulta: 'listar', limite: 5 })[0]!.name).toBe('clientes_listar')
    expect(searchTools(entries, { consulta: 'listar', preferirDominio: 'campanhas', limite: 5 })[0]!.name).toBe('campanhas_listar')
    expect(searchTools(entries, { consulta: 'listar', preferirDominio: 'agenda', limite: 5 }).map((hit) => hit.name)).not.toContain('agenda_tarefa_criar')
    expect(searchTools(entries, { consulta: '', preferirDominio: 'agenda', limite: 1 })[0]!.name).toBe('agenda_tarefa_criar')
  })

  it('respeita o limite', () => {
    expect(searchTools(entries, { consulta: 'listar', limite: 1 })).toHaveLength(1)
  })

  it('resumo de uma linha: a primeira frase, cortada', () => {
    expect(oneLineSummary('Lista os clientes. Aceita filtros e paginação.')).toBe('Lista os clientes.')
    expect(oneLineSummary('x'.repeat(300), 20)).toHaveLength(20)
  })
})
