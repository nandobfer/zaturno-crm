import { describe, expect, it } from 'vitest'
import { fallbackSessionTitle, friendlyError, stepLabelOf } from '@/features/assistant/friendly'
import { toMessageDto, toSessionDto } from '@/features/assistant/server/sessions'
import { applyLiveLine } from '@/features/assistant/live-message'
import { instructionsFor } from '@/features/assistant/server/runner'
import { DEFAULT_ASSISTANT_FEATURE } from '@/features/ai/schemas'

describe('linguagem amigável do assistente (sem termos técnicos)', () => {
  it('passo de ferramenta vira rótulo humano pelo domínio, nunca o nome da ferramenta', () => {
    expect(stepLabelOf({ name: 'clientes_listar', group: 'clientes', risk: 'read' })).toBe('Consultando clientes')
    expect(stepLabelOf({ name: 'tarefas_criar', group: 'agenda', risk: 'write' })).toBe('Atualizando a agenda')
    expect(stepLabelOf({ name: 'read_app_doc', group: 'geral', risk: 'read' })).toBe('Consultando a documentação do CRM')
    expect(stepLabelOf({ name: 'x', group: 'desconhecido', risk: 'read' })).toBe('Trabalhando no seu pedido')
  })

  it('ZC-88: buscar e carregar ferramentas aparecem só com rótulo humano', () => {
    for (const name of ['ferramentas_buscar', 'ferramenta_executar']) expect(stepLabelOf({ name, group: 'ferramentas', risk: 'read' })).toBe('Procurando o recurso certo')
  })

  it('ZC-88/ZC-91: corte do histórico, estado das instruções e contagens do turno não saem nos DTOs', () => {
    const session = toSessionDto({
      _id: 's1', title: 't', summary: '', titleSource: 'auto', status: 'idle', archived: false, messageCount: 2, lastMessageAt: new Date(), createdAt: new Date(),
      historyCut: { fromSeq: 4, compactBeforeSeq: 6, summary: 'Resumo do corte', omitted: 4, at: new Date() },
      promptState: { hashes: { base: 'abc123' }, memoryBlock: 'Memória congelada', memoryCompanyId: null },
    } as never)
    const message = toMessageDto({ _id: 'm1', role: 'assistant', kind: 'message', text: 'Ok', status: 'complete', errorCode: null, createdAt: new Date(), parts: [{ type: 'tool', id: 'c1', name: 'clientes_listar', group: 'clientes', label: 'Consultando clientes', state: 'done', input: '{}', output: '{}', error: null, errorCode: null, confirmation: null, durationMs: 1 }], toolStats: { modo: 'dynamic', buscas: 1, etapasDetalhe: [{ cacheLido: 900 }] } } as never)
    for (const forbidden of ['clientes_listar', 'historyCut', 'Resumo do corte', 'promptState', 'Memória congelada', 'toolStats', 'buscas', 'cacheLido']) expect(JSON.stringify([session, message])).not.toContain(forbidden)
  })

  it('erros viram frases humanas por código', () => {
    expect(friendlyError('FORBIDDEN')).toBe('Seu perfil não permite fazer isso por aqui.')
    expect(friendlyError('provider')).toBe('Não consegui responder agora. Tente novamente em instantes.')
    expect(friendlyError('ZOD_STACK_TRACE')).toBe('Não consegui concluir essa ação agora.')
  })

  it('título de reserva: "Conversa de dd/MM"', () => {
    expect(fallbackSessionTitle(new Date(2026, 10, 21))).toBe('Conversa de 21/11')
  })

  it('o DTO da mensagem NÃO leva nome da ferramenta, entrada, resultado, erro cru, modelo nem tokens', () => {
    const dto = toMessageDto({
      _id: 'm1' as never,
      role: 'assistant',
      kind: 'message',
      text: 'Pronto.',
      status: 'error',
      errorCode: 'provider',
      createdAt: new Date(),
      parts: [
        { type: 'tool', id: 't1', name: 'clientes_listar', group: 'clientes', label: 'Consultando clientes', state: 'error', input: '{"q":"x"}', output: '{"secret":1}', error: 'ZodError: at line 3', errorCode: 'FORBIDDEN', confirmation: null, durationMs: 12 },
        { type: 'text', text: 'Pronto.' },
      ],
    })
    const json = JSON.stringify(dto)
    for (const forbidden of ['clientes_listar', '{"q"', 'secret', 'ZodError', 'durationMs', 'usage', 'model', 'tokens']) expect(json).not.toContain(forbidden)
    expect(dto.parts[0]).toEqual({ type: 'step', id: 't1', label: 'Consultando clientes', state: 'error', errorCode: 'FORBIDDEN', confirmation: null })
  })

  it('o stream monta a resposta ao vivo por passos e textos', () => {
    let live = applyLiveLine(null, { type: 'turn-start', messageId: 'a1', startedAt: 'x' })
    live = applyLiveLine(live, { type: 'step-start', id: 's1', label: 'Consultando clientes' })
    live = applyLiveLine(live, { type: 'step-end', id: 's1', state: 'done', errorCode: null, confirmation: null })
    live = applyLiveLine(live, { type: 'text-delta', text: 'Olá' })
    live = applyLiveLine(live, { type: 'text-delta', text: ', tudo certo.' })
    expect(live?.parts).toEqual([{ type: 'step', id: 's1', label: 'Consultando clientes', state: 'done', errorCode: null, confirmation: null }, { type: 'text', text: 'Olá, tudo certo.' }])
    expect(applyLiveLine(live, { type: 'turn-end', messageId: 'a1', status: 'complete', errorCode: null })).toBeNull()
  })

  it('o prompt traz o nome configurado, a regra sem termos técnicos e PROÍBE a recusa inventada', () => {
    const prompt = instructionsFor({ ...DEFAULT_ASSISTANT_FEATURE, displayName: 'Agente Titania' }, { personName: 'Ana', companyName: 'Acme', companySlug: 'acme', memories: '#m_1 Atendemos o Paraná', skills: [{ name: 'proposta', description: 'Monta propostas' }] })
    expect(prompt).toContain('Seu nome é Agente Titania.')
    expect(prompt).toContain('Nunca cite nomes de ferramentas')
    expect(prompt).toContain('Nunca diga que não pode fazer algo que as suas ferramentas permitem')
    expect(prompt).toContain('Empresa aberta no CRM: Acme (acme)')
    expect(prompt).toContain('Atendemos o Paraná')
    expect(prompt).toContain('- proposta: Monta propostas')
  })
})
