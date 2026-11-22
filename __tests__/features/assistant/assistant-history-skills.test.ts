import { describe, expect, it } from 'vitest'
import { parseTitleOutput, selectHistory, stripPastReasoning, withTurnContext } from '@/features/assistant/history'
import { parseGithubSource, parseSkillMarkdown, skillsCatalogBlock, skillWindow } from '@/features/assistant/skills'

describe('histórico do turno', () => {
  const turn = (role: 'user' | 'assistant', size: number) => ({ role, modelMessages: [{ role, content: 'x'.repeat(size) }] })

  it('corta por turno inteiro dentro do orçamento, começa pela pessoa e põe o resumo no lugar', () => {
    const stored = [turn('user', 50), turn('assistant', 50), turn('user', 50), turn('assistant', 50)]
    const { messages, omitted } = selectHistory(stored, 'Falamos de produtos.', 200)
    expect(omitted).toBe(2)
    expect(messages[0]).toMatchObject({ role: 'user', content: expect.stringContaining('Falamos de produtos.') })
    expect(messages.slice(2)).toEqual([...stored[2]!.modelMessages, ...stored[3]!.modelMessages])
  })

  it('o turno mais novo sempre entra, mesmo maior que o orçamento', () => {
    expect(selectHistory([turn('user', 500)], '', 10).messages).toHaveLength(1)
  })

  it('tira o raciocínio dos turnos passados e remove a mensagem que fica vazia', () => {
    const result = stripPastReasoning([
      { role: 'assistant', content: [{ type: 'reasoning', text: 'a' }, { type: 'text', text: 'oi' }] },
      { role: 'assistant', content: [{ type: 'reasoning', text: 'b' }] },
    ])
    expect(result).toEqual([{ role: 'assistant', content: [{ type: 'text', text: 'oi' }] }])
  })

  it('a data do turno vai só no fim da última mensagem da pessoa', () => {
    const result = withTurnContext([{ role: 'user', content: 'a' }, { role: 'assistant', content: 'b' }, { role: 'user', content: 'c' }], 'agora') as Array<{ content: unknown }>
    expect(result[0]!.content).toBe('a')
    expect(result[2]!.content).toEqual([{ type: 'text', text: 'c' }, { type: 'text', text: '(agora)' }])
  })
})

describe('título e resumo gerados pelo modelo', () => {
  it('não corta a saída da IA: título acima de 60 caracteres é mantido inteiro', () => {
    const title = 'Revisão completa das propostas enviadas para clientes do Paraná em novembro'
    expect(title.length).toBeGreaterThan(60)
    expect(parseTitleOutput(`texto antes {"title": "${title}", "summary": "Resumo."} depois`)).toEqual({ title, summary: 'Resumo.' })
  })

  it('acima do teto de proteção: título recusado (vale o de reserva) e resumo descartado', () => {
    expect(parseTitleOutput(`{"title": "${'a'.repeat(201)}", "summary": "x"}`)).toBeNull()
    expect(parseTitleOutput(`{"title": "Ok", "summary": "${'b'.repeat(2001)}"}`)).toEqual({ title: 'Ok', summary: '' })
    expect(parseTitleOutput('sem json')).toBeNull()
  })
})

describe('skills', () => {
  it('lê o frontmatter do SKILL.md', () => {
    expect(parseSkillMarkdown('---\nname: monta-proposta\ndescription: "Monta propostas"\n---\nPasso 1')).toEqual({ name: 'monta-proposta', description: 'Monta propostas', body: 'Passo 1' })
    expect(() => parseSkillMarkdown('sem frontmatter')).toThrow()
    expect(() => parseSkillMarkdown('---\nname: Nome Invalido\ndescription: x\n---\n')).toThrow(/name/)
  })

  it('origem do GitHub: dono/repo/pasta e URL com ref; recusa caminho com ..', () => {
    expect(parseGithubSource('dono/repo/skills/x')).toEqual({ owner: 'dono', repo: 'repo', ref: null, path: 'skills/x' })
    expect(parseGithubSource('https://github.com/dono/repo/tree/main/skills/x/SKILL.md')).toEqual({ owner: 'dono', repo: 'repo', ref: 'main', path: 'skills/x' })
    expect(parseGithubSource('dono/../etc')).toBeNull()
    expect(parseGithubSource('so-um')).toBeNull()
  })

  it('janela de linhas numeradas e bloco do prompt', () => {
    const window = skillWindow('a\nb\nc\nd', 2, 2)
    expect(window).toEqual({ startLine: 2, endLine: 3, totalLines: 4, truncated: true, text: '2: b\n3: c' })
    expect(skillsCatalogBlock([])).toBe('')
    expect(skillsCatalogBlock([{ name: 'x', description: 'faz  x' }])).toContain('- x: faz x')
  })
})
