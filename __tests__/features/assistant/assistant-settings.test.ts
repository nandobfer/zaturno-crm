import { describe, expect, it } from 'vitest'
import { AI_FEATURE_IDS, AI_FEATURE_LABELS, AI_TABS } from '@/features/ai/constants'
import { assistantFeatureSchema, DEFAULT_ASSISTANT_FEATURE } from '@/features/ai/schemas'
import { ASSISTANT_DEFAULT_NAME, ASSISTANT_NAME_MAX } from '@/features/assistant/constants'
import { assertKnownAssistantTools, assistantToolMetas } from '@/features/assistant/server/tool-catalog'
import { MCP_TOOLS } from '@/features/mcp/tools'
import { confirmationLocked, nextConfirmationOverrides, toolConfirms } from '@/features/assistant/tool-tree'

describe('configuração do Agente Assistente (uso de IA "assistant")', () => {
  it('o uso e a aba existem no mesmo padrão dos demais', () => {
    expect(AI_FEATURE_IDS).toContain('assistant')
    expect(AI_TABS).toContain('assistente')
    expect(AI_FEATURE_LABELS.assistant).toBe('Agente Assistente')
  })

  it('nasce desligado, com o nome "Agente Titania" e sem ferramenta desligada', () => {
    expect(DEFAULT_ASSISTANT_FEATURE.enabled).toBe(false)
    expect(DEFAULT_ASSISTANT_FEATURE.displayName).toBe('Agente Titania')
    expect(ASSISTANT_DEFAULT_NAME).toBe('Agente Titania')
    expect(DEFAULT_ASSISTANT_FEATURE.disabledTools).toEqual([])
    expect(assistantFeatureSchema.safeParse(DEFAULT_ASSISTANT_FEATURE).success).toBe(true)
  })

  it('nome de exibição: obrigatório e com limite de tamanho', () => {
    expect(assistantFeatureSchema.safeParse({ ...DEFAULT_ASSISTANT_FEATURE, displayName: '  ' }).success).toBe(false)
    expect(assistantFeatureSchema.safeParse({ ...DEFAULT_ASSISTANT_FEATURE, displayName: 'x'.repeat(ASSISTANT_NAME_MAX + 1) }).success).toBe(false)
    expect(assistantFeatureSchema.safeParse({ ...DEFAULT_ASSISTANT_FEATURE, displayName: 'Agente Oberon' }).success).toBe(true)
  })

  it('cor do botão: preto por padrão, só preto ou cor primária; configuração antiga sem o campo lê o padrão', () => {
    expect(DEFAULT_ASSISTANT_FEATURE.fabColor).toBe('black')
    expect(assistantFeatureSchema.safeParse({ ...DEFAULT_ASSISTANT_FEATURE, fabColor: 'primary' }).success).toBe(true)
    expect(assistantFeatureSchema.safeParse({ ...DEFAULT_ASSISTANT_FEATURE, fabColor: 'azul' }).success).toBe(false)
    const { fabColor: _ignored, ...legacy } = DEFAULT_ASSISTANT_FEATURE
    void _ignored
    // `loadAiFeature` mescla o documento salvo sobre os padrões antes de validar.
    const parsed = assistantFeatureSchema.safeParse({ ...DEFAULT_ASSISTANT_FEATURE, ...legacy })
    expect(parsed.success && parsed.data.fabColor).toBe('black')
  })

  it('ligado exige provedor e modelo; o provedor precisa executar as ferramentas do CRM', () => {
    expect(assistantFeatureSchema.safeParse({ ...DEFAULT_ASSISTANT_FEATURE, enabled: true }).success).toBe(false)
    expect(assistantFeatureSchema.safeParse({ ...DEFAULT_ASSISTANT_FEATURE, enabled: true, provider: 'openai', model: 'gpt-x' }).success).toBe(true)
  })

  it('ferramenta desconhecida nas desligadas ou nos ajustes de confirmação → 400 ASSISTANT_TOOL_NOT_FOUND', () => {
    expect(() => assertKnownAssistantTools({ disabledTools: ['clientes_listar', 'memoria_lembrar'], confirmationOverrides: { clientes_listar: true, produtos_excluir: true } })).not.toThrow()
    expect(() => assertKnownAssistantTools({ disabledTools: ['nao_existe'], confirmationOverrides: {} })).toThrow(expect.objectContaining({ status: 400, code: 'ASSISTANT_TOOL_NOT_FOUND' }))
  })

  it('fonte única: o catálogo do assistente traz TODAS as ferramentas do MCP (ZC-19), sem duplicar nome', () => {
    const names = assistantToolMetas().map((tool) => tool.name)
    for (const tool of MCP_TOOLS) expect(names).toContain(tool.name)
    expect(new Set(names).size).toBe(names.length)
  })

  it('irreversíveis SEMPRE pedem confirmação: o ajuste não as desliga e a gravação recusa (400)', () => {
    const destructive = { name: 'produtos_excluir', risk: 'destructive' as const }
    expect(toolConfirms(destructive, {})).toBe(true)
    expect(toolConfirms(destructive, { produtos_excluir: false })).toBe(true)
    expect(nextConfirmationOverrides(destructive, {}, false)).toEqual({})
    for (const name of ['campanhas_iniciar', 'campanhas_abortar', 'atendimento_responder', 'usuarios_excluir'])
      expect(() => assertKnownAssistantTools({ disabledTools: [], confirmationOverrides: { [name]: false } })).toThrow(expect.objectContaining({ status: 400, code: 'ASSISTANT_CONFIRMATION_LOCKED' }))
  })

  it('ZC-42: o reset da conversa do contato está no catálogo do assistente, só com conversations.reset e sempre sob confirmação', () => {
    const meta = assistantToolMetas().find((tool) => tool.name === 'atendimento_conversa_resetar')
    expect(meta).toMatchObject({ risk: 'destructive', permissions: ['conversations.reset'] })
    expect(confirmationLocked(meta!)).toBe(true)
    expect(() => assertKnownAssistantTools({ disabledTools: [], confirmationOverrides: { atendimento_conversa_resetar: false } })).toThrow(expect.objectContaining({ status: 400, code: 'ASSISTANT_CONFIRMATION_LOCKED' }))
  })

  it('as demais seguem o ajuste: padrão sem confirmação; o ajuste igual ao padrão sai da lista', () => {
    const write = { name: 'tarefas_criar', risk: 'write' as const }
    expect(toolConfirms(write, {})).toBe(false)
    expect(nextConfirmationOverrides(write, {}, true)).toEqual({ tarefas_criar: true })
    expect(toolConfirms(write, { tarefas_criar: true })).toBe(true)
    expect(nextConfirmationOverrides(write, { tarefas_criar: true }, false)).toEqual({})
  })
})
