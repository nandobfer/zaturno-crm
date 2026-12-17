import { describe, expect, it } from 'vitest'
import { buildHistory, compactedNotice, compactToolResults, planHistoryCut, type HistoryCut, type StoredTurnMessages } from '@/features/assistant/history'

/**
 * Histórico em blocos (ZC-91, cache de prompt): entre um corte e outro o histórico enviado só cresce no fim; o corte só
 * acontece ao passar do orçamento, volta para cerca de metade dele e compacta os resultados antigos de ferramentas.
 */

const BIG = 'r'.repeat(2_000)
/** Mesmo critério do módulo: soma do JSON de cada mensagem gravada. */
const sizeOf = (turns: StoredTurnMessages[]) => turns.reduce((total, turn) => total + JSON.stringify(turn.modelMessages).length, 0)

const user = (seq: number, text = `pedido ${seq}`): StoredTurnMessages => ({ seq, role: 'user', modelMessages: [{ role: 'user', content: [{ type: 'text', text }, { type: 'text', text: '(Contexto do turno: agora é …)' }] }] })
const answer = (seq: number, tool = 'clientes_listar', output: unknown = BIG, proxied = false): StoredTurnMessages => ({
  seq,
  role: 'assistant',
  modelMessages: [
    { role: 'assistant', content: [{ type: 'tool-call', toolCallId: `c${seq}`, toolName: proxied ? 'ferramenta_executar' : tool, input: proxied ? { nome: tool, entrada: {} } : {} }] },
    { role: 'tool', content: [{ type: 'tool-result', toolCallId: `c${seq}`, toolName: proxied ? 'ferramenta_executar' : tool, output: { type: 'text', value: output } }] },
    { role: 'assistant', content: `resposta ${seq}` },
  ],
})

function conversation(turns: number): StoredTurnMessages[] {
  return Array.from({ length: turns }, (_, index) => [user(index * 2), answer(index * 2 + 1)]).flat()
}

describe('histórico em blocos', () => {
  it('sem corte, o histórico do turno N+1 começa exatamente com o do turno N mais a resposta', () => {
    const turnN = [...conversation(2), user(4)]
    const sentN = buildHistory(turnN, null)
    const turnN1 = [...turnN, answer(5), user(6)]
    expect(planHistoryCut(turnN1, null, 'resumo', { budget: 1_000_000 })).toEqual({ cut: null, changed: false })
    const sentN1 = buildHistory(turnN1, null)
    expect(sentN1.slice(0, sentN.length)).toEqual(sentN)
    expect(sentN1.slice(sentN.length)).toEqual([...answer(5).modelMessages, ...user(6).modelMessages])
  })

  it('o corte só acontece ao passar do orçamento e volta para cerca de metade dele, mantendo o turno anterior e o atual', () => {
    const turns = [...conversation(6), user(12)]
    const size = sizeOf(turns)
    expect(planHistoryCut(turns, null, 'r', { budget: size }).changed).toBe(false)
    const { cut, changed } = planHistoryCut(turns, null, 'Falamos de clientes.', { budget: size - 1, now: new Date('2026-12-17T12:00:00Z') })
    expect(changed).toBe(true)
    // Turno anterior = pedido 10 + resposta 11; atual = pedido 12.
    expect(cut).toMatchObject({ compactBeforeSeq: 10, summary: 'Falamos de clientes.' })
    // Aqui a compactação sozinha já cabe em metade do orçamento: nada é omitido e não há resumo.
    expect(cut).toMatchObject({ fromSeq: 0, omitted: 0 })
    expect(JSON.stringify(buildHistory(turns, cut)).length).toBeLessThan((size - 1) * 0.6)
    expect(buildHistory(turns, cut)[0]).toEqual(turns[0]!.modelMessages[0])
    // Janela menor que a compactação: as mais antigas viram o resumo; o anterior e o atual ficam sempre.
    const tight = planHistoryCut(turns, null, 'Falamos de clientes.', { budget: size - 1, ratio: 0.1 }).cut!
    expect(tight.fromSeq).toBeGreaterThan(0)
    expect(tight.fromSeq).toBeLessThanOrEqual(10)
    expect(tight.omitted).toBe(tight.fromSeq)
    const sent = buildHistory(turns, tight)
    expect(sent[0]).toMatchObject({ role: 'user', content: expect.stringContaining(`${tight.omitted} mensagens antigas`) })
    expect(sent[1]).toEqual({ role: 'assistant', content: 'Entendido.' })
  })

  it('o ponto de corte e o resumo se mantêm até o orçamento encher de novo; o histórico só cresce no fim', () => {
    const turns = [...conversation(6), user(12)]
    const budget = sizeOf(turns) - 1
    const first = planHistoryCut(turns, null, 'Resumo 1', { budget }).cut!
    const before = buildHistory(turns, first)
    const grown = [...turns, answer(13, 'clientes_listar', 'pequeno'), user(14)]
    // O resumo da lista de conversas mudou no meio do caminho: o do corte não muda.
    const again = planHistoryCut(grown, first, 'Resumo 2', { budget })
    expect(again).toEqual({ cut: first, changed: false })
    const after = buildHistory(grown, again.cut)
    expect(after.slice(0, before.length)).toEqual(before)
    expect(JSON.stringify(after)).not.toContain('Resumo 2')
    // Encheu de novo: corte novo, sempre para a frente.
    const full = [...grown, ...Array.from({ length: 6 }, (_, index) => [answer(15 + index * 2), user(16 + index * 2)]).flat()]
    const next = planHistoryCut(full, first, 'Resumo 3', { budget })
    expect(next.changed).toBe(true)
    expect(next.cut!.fromSeq).toBeGreaterThanOrEqual(first.fromSeq)
    expect(next.cut!.summary).toBe('Resumo 3')
  })

  it('a compactação troca os resultados antigos pelo aviso, preserva o turno anterior, o atual e as buscas, e mantém o toolCallId', () => {
    const turns = [user(0), answer(1, 'funil_tabela_leads', BIG, true), user(2), answer(3, 'ferramentas_buscar', BIG), user(4), answer(5), user(6)]
    const compacted = compactToolResults(turns, 4)
    const resultOf = (turn: StoredTurnMessages) => (turn.modelMessages[1] as { content: Array<{ toolCallId: string; toolName: string; output: { value: unknown } }> }).content[0]!
    // Pela proxy, o aviso usa o nome da ferramenta REAL.
    expect(resultOf(compacted[1]!)).toEqual({ type: 'tool-result', toolCallId: 'c1', toolName: 'ferramenta_executar', output: { type: 'text', value: compactedNotice('funil_tabela_leads') } })
    expect(resultOf(compacted[3]!).output.value).toBe(BIG)
    expect(resultOf(compacted[5]!).output.value).toBe(BIG)
    // A chamada continua igual (par com o resultado).
    expect(compacted[1]!.modelMessages[0]).toEqual(turns[1]!.modelMessages[0])
    // Resultado pequeno não é trocado.
    expect(compactToolResults([user(0), answer(1, 'conta_resumo', 'ok')], 5)[1]).toEqual(answer(1, 'conta_resumo', 'ok'))
  })

  it('o mesmo corte gera sempre o mesmo histórico (compactação na leitura, sem reescrever o banco)', () => {
    const turns = [...conversation(4), user(8)]
    const cut: HistoryCut = { fromSeq: 2, compactBeforeSeq: 6, summary: 'r', omitted: 2, at: new Date() }
    expect(buildHistory(turns, cut)).toEqual(buildHistory(structuredClone(turns), cut))
    expect(JSON.stringify(turns)).not.toContain('omitido')
  })
})
