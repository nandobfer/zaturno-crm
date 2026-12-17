import { describe, expect, it } from 'vitest'
import { AI_FEATURE_IDS, AI_FEATURE_LABELS, AI_TABS } from '@/features/ai/constants'
import { assistantFeatureSchema, DEFAULT_ASSISTANT_FEATURE } from '@/features/ai/schemas'
import { ASSISTANT_DEFAULT_NAME, ASSISTANT_NAME_MAX } from '@/features/assistant/constants'
import { ASSISTANT_TOOL_NAMES, assertKnownAssistantTools, assistantToolMetas } from '@/features/assistant/server/tool-catalog'
import { normalizeRetiredAssistantTools } from '@/features/assistant/retired-tools'
import { MCP_TOOLS } from '@/features/mcp/tools'
import { ASSISTANT_DOMAIN_LABELS } from '@/features/assistant/constants'
import { ASSISTANT_OWN_GROUP_LABELS, buildAssistantToolTree, confirmationLocked, enableLocked, nextConfirmationOverrides, toolConfirms } from '@/features/assistant/tool-tree'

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

  it('ZC-88: entrega das ferramentas sob demanda por padrão; só "dynamic" ou "full"; configuração antiga sem o campo lê o padrão', () => {
    expect(DEFAULT_ASSISTANT_FEATURE.toolLoading).toBe('dynamic')
    expect(assistantFeatureSchema.safeParse({ ...DEFAULT_ASSISTANT_FEATURE, toolLoading: 'full' }).success).toBe(true)
    expect(assistantFeatureSchema.safeParse({ ...DEFAULT_ASSISTANT_FEATURE, toolLoading: 'metade' }).success).toBe(false)
    const { toolLoading: _ignored, ...legacy } = DEFAULT_ASSISTANT_FEATURE
    void _ignored
    const parsed = assistantFeatureSchema.safeParse({ ...DEFAULT_ASSISTANT_FEATURE, ...legacy })
    expect(parsed.success && parsed.data.toolLoading).toBe('dynamic')
  })

  it('ZC-88/ZC-91: metadados das meta-ferramentas (busca e proxy: grupo próprio com rótulo nos dois mapas, leitura, sem permissão, sem confirmação) e sempre ligadas', () => {
    const metas = assistantToolMetas().filter((tool) => tool.group === 'ferramentas')
    expect(metas.map(({ name, group, risk, permissions }) => ({ name, group, risk, permissions }))).toEqual([
      { name: 'ferramentas_buscar', group: 'ferramentas', risk: 'read', permissions: [] },
      { name: 'ferramenta_executar', group: 'ferramentas', risk: 'read', permissions: [] },
    ])
    for (const meta of metas) {
      expect(toolConfirms(meta, {})).toBe(false)
      expect(confirmationLocked(meta)).toBe(false)
      expect(enableLocked(meta)).toBe(true)
    }
    expect(ASSISTANT_OWN_GROUP_LABELS.ferramentas).toBe('Descoberta de ferramentas')
    expect(ASSISTANT_DOMAIN_LABELS.ferramentas).toEqual({ read: 'Procurando o recurso certo', write: 'Procurando o recurso certo' })
    expect(buildAssistantToolTree(metas)[0]!.label).toBe('Descoberta de ferramentas')
    expect(enableLocked({ name: 'clientes_listar' })).toBe(false)
    expect(() => assertKnownAssistantTools({ disabledTools: ['ferramentas_buscar'], confirmationOverrides: {} })).toThrow(expect.objectContaining({ status: 400, code: 'ASSISTANT_TOOL_LOCKED' }))
    // Pedir confirmação nelas é recusado (a confirmação é a da ferramenta real) e ignorado no turno.
    expect(() => assertKnownAssistantTools({ disabledTools: [], confirmationOverrides: { ferramenta_executar: true } })).toThrow(expect.objectContaining({ status: 400, code: 'ASSISTANT_TOOL_LOCKED' }))
    expect(() => assertKnownAssistantTools({ disabledTools: ['ferramenta_executar'], confirmationOverrides: {} })).toThrow(expect.objectContaining({ status: 400, code: 'ASSISTANT_TOOL_LOCKED' }))
    expect(toolConfirms({ name: 'ferramenta_executar', risk: 'read' }, { ferramenta_executar: true })).toBe(false)
    expect(() => assertKnownAssistantTools({ disabledTools: [], confirmationOverrides: { ferramentas_buscar: false } })).not.toThrow()
    expect(toolConfirms({ name: 'ferramentas_buscar', risk: 'read' }, { ferramentas_buscar: true })).toBe(false)
    expect(nextConfirmationOverrides({ name: 'ferramentas_buscar', risk: 'read' }, {}, true)).toEqual({})
  })

  it('ZC-91: nomes aposentados — o trocado leva a política para o substituto, o retirado sai, e o nome novo explícito prevalece', () => {
    const legacy = { disabledTools: ['tela_elementos_listar', 'clientes_listar', 'ferramentas_carregar'], confirmationOverrides: { ferramentas_carregar: false, tarefas_criar: true, tela_elementos_listar: true } }
    expect(() => assertKnownAssistantTools(legacy)).toThrow(expect.objectContaining({ status: 400, code: 'ASSISTANT_TOOL_NOT_FOUND' }))
    const normalized = normalizeRetiredAssistantTools(legacy)
    // Desligada antes continua desligada com o nome novo (não reativa a consulta da tela).
    expect(normalized).toEqual({ disabledTools: ['tela_consultar', 'clientes_listar'], confirmationOverrides: { tarefas_criar: true, tela_consultar: true } })
    expect(() => assertKnownAssistantTools(normalized)).not.toThrow()
    expect(normalizeRetiredAssistantTools({ disabledTools: [], confirmationOverrides: { tela_elementos_listar: true, tela_consultar: false } }).confirmationOverrides).toEqual({ tela_consultar: false })
    expect(normalizeRetiredAssistantTools({ disabledTools: ['tela_elementos_listar', 'tela_consultar'], confirmationOverrides: {} }).disabledTools).toEqual(['tela_consultar'])
    expect(ASSISTANT_TOOL_NAMES.has('ferramentas_carregar')).toBe(false)
    expect(ASSISTANT_TOOL_NAMES.has('tela_elementos_listar')).toBe(false)
  })

  it('as demais seguem o ajuste: padrão sem confirmação; o ajuste igual ao padrão sai da lista', () => {
    const write = { name: 'tarefas_criar', risk: 'write' as const }
    expect(toolConfirms(write, {})).toBe(false)
    expect(nextConfirmationOverrides(write, {}, true)).toEqual({ tarefas_criar: true })
    expect(toolConfirms(write, { tarefas_criar: true })).toBe(true)
    expect(nextConfirmationOverrides(write, { tarefas_criar: true }, false)).toEqual({})
  })
})
