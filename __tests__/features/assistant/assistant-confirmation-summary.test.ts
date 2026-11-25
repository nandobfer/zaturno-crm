import { describe, expect, it, vi } from 'vitest'

vi.mock('@/features/assistant/server/turn-tools', () => ({ runAppTool: vi.fn() }))

import { describeAction, detailToolFor, nameOf } from '@/features/assistant/server/confirmation-summary'
import { MCP_TOOLS } from '@/features/mcp/tools'

const identity = { userId: '999999999999999999999999', authId: 'a', sessionId: 's', displayName: 'Agente Titania', companySlug: 'acme', companyId: null }
const tool = (name: string) => MCP_TOOLS.find((item) => item.name === name)!

describe('limite mensal de gasto com WhatsApp (ZC-45)', () => {
  const limit = { name: 'configuracoes_whatsapp_limite_definir', title: 'Definir limite mensal de gasto com WhatsApp', label: 'x' }
  const read = vi.fn(async () => ({ limites: { empresa: { consumo: 150 }, consumoPorNumero: { ['a'.repeat(24)]: 20 } } }))

  it('valor já ultrapassado com ação que bloqueia: o cartão diz a consequência imediata', async () => {
    const summary = await describeAction(limit, { escopo: 'empresa', limite: 100, aoAtingir: 'bloquear_todos' }, identity, async () => null, read)
    expect(summary).toBe(
      'Definir limite mensal de gasto com WhatsApp\nEscopo: Empresa (total)\nLimite mensal: R$\u00a0100,00\nAo atingir: Bloquear todos os envios\nEste valor já foi ultrapassado neste mês. Todos os envios de WhatsApp da empresa, exceto reações, serão bloqueados assim que você salvar.',
    )
  })

  it('abaixo do consumo ou "Só avisar": sem consequência', async () => {
    expect(await describeAction(limit, { escopo: 'numero', numeroId: 'a'.repeat(24), limite: 50, aoAtingir: 'bloquear_todos' }, identity, async () => null, read)).not.toContain('bloqueados')
    expect(await describeAction(limit, { escopo: 'empresa', limite: 100, aoAtingir: 'so_avisar' }, identity, async () => null, read)).not.toContain('assim que você salvar')
  })

  it('não promete pausar campanhas antes da próxima tentativa de envio', async () => {
    const summary = await describeAction(limit, { escopo: 'empresa', limite: 100, aoAtingir: 'pausar_campanhas' }, identity, async () => null, read)
    expect(summary).toContain('Novos disparos de campanhas da empresa serão recusados. As campanhas em andamento serão pausadas na próxima tentativa de envio.')
    expect(summary).not.toContain('assim que você salvar')
  })
})

describe('resumo da ação a confirmar', () => {
  it('acha a ferramenta de detalhe do recurso do caminho', () => {
    expect(detailToolFor(tool('produtos_excluir'))?.name).toBe('produtos_detalhar')
    expect(detailToolFor(tool('campanhas_iniciar'))?.name).toBe('campanhas_detalhar')
    expect(detailToolFor(tool('atendimento_responder'))?.name).toBe('atendimento_conversa_detalhar')
  })

  it('mostra o ALVO resolvido no servidor e o conteúdo que sai, sem JSON nem ids', async () => {
    const resolve = vi.fn(async () => 'Maria Souza')
    const summary = await describeAction({ name: 'atendimento_responder', title: 'Responder conversa', label: 'x' }, { id: 'aaaaaaaaaaaaaaaaaaaaaaaa', texto: 'Seu pedido sai amanhã.' }, identity, resolve)
    expect(summary).toBe('Responder conversa: Maria Souza\nMensagem: “Seu pedido sai amanhã.”')
    expect(resolve).toHaveBeenCalledWith(expect.objectContaining({ name: 'atendimento_conversa_detalhar' }), expect.objectContaining({ id: 'aaaaaaaaaaaaaaaaaaaaaaaa' }), identity)
    expect(summary).not.toContain('aaaaaaaa')
    expect(summary).not.toContain('{')
  })

  it('o alvo é o da entrada gravada: id do produto B → nome do produto B', async () => {
    const names: Record<string, string> = { a1a1a1a1a1a1a1a1a1a1a1a1: 'Produto A', b2b2b2b2b2b2b2b2b2b2b2b2: 'Produto B' }
    const summary = await describeAction({ name: 'produtos_excluir', title: 'Excluir produto', label: 'x' }, { id: 'b2b2b2b2b2b2b2b2b2b2b2b2' }, identity, async (_detail, input) => names[String(input.id)] ?? null)
    expect(summary).toBe('Excluir produto: Produto B')
  })

  it('sem detalhe legível, fica o título; nome vem também de um nível abaixo', async () => {
    expect(await describeAction({ name: 'usuarios_excluir', title: 'Excluir usuário', label: 'x' }, { id: 'x' }, identity, async () => null)).toBe('Excluir usuário')
    expect(nameOf({ data: { contato: { nome: 'João' } } })).toBe('João')
    expect(nameOf({ data: { nome: 'Caneta' } })).toBe('Caneta')
  })

  it('ZC-28: segredo da entrada (token do WhatsApp) nunca chega ao resumo nem ao resolvedor do alvo', async () => {
    const resolve = vi.fn(async () => null)
    const input = { wabaId: '1', phoneNumberId: '2', appId: '3', accessToken: 'EAAG-segredo', appSecret: 'app-segredo' }
    for (const name of ['configuracoes_whatsapp_numero_cadastrar', 'configuracoes_whatsapp_numero_alterar']) {
      const summary = await describeAction({ name, title: 'Número do WhatsApp', label: 'x' }, { ...input, numeroId: 'a'.repeat(24), twoStepPin: '123456' }, identity, resolve)
      expect(summary).not.toContain('segredo')
      expect(summary).not.toContain('123456')
    }
    for (const call of resolve.mock.calls) expect(JSON.stringify(call)).not.toContain('segredo')
  })

  it('ZC-28: o que a tela confirmava num diálogo próprio aparece no cartão (desligar com conversas)', async () => {
    const off = await describeAction({ name: 'agente_vendedor_situacao_alterar', title: 'Ligar ou desligar o Agente Vendedor', label: 'x' }, { ativo: false, confirmarConversas: true }, identity, async () => null)
    expect(off).toBe('Ligar ou desligar o Agente Vendedor\nLigado: não\nPassar as conversas em andamento ao vendedor de cada cliente ou ao Bolsão: sim')
  })

  it('ZC-42 v2: reset por número mostra o contato, o número legível e a escolha das memórias, sem ids', async () => {
    const N1 = 'a1a1a1a1a1a1a1a1a1a1a1a1'
    const CT = 'c1c1c1c1c1c1c1c1c1c1c1c1'
    const read = vi.fn(async () => ({
      contato: { id: CT, nome: 'Fulano' },
      precisaNumero: true,
      numeros: [
        { numero: N1, rotulo: 'Comercial', numeroExibicao: '+55 11 90000-0001', mensagens: 12, apagaMemorias: false },
        { numero: 'b2b2b2b2b2b2b2b2b2b2b2b2', rotulo: 'Suporte', numeroExibicao: null, mensagens: 0, apagaMemorias: true },
        { numero: 'todos', rotulo: 'Todos os números', numeroExibicao: null, mensagens: 12, apagaMemorias: true },
      ],
      memorias: { quantidade: 4 },
    }))
    const reset = { name: 'atendimento_conversa_resetar', title: 'Resetar conversa do contato', label: 'x' }
    const summary = await describeAction(reset, { contactId: CT, numero: N1, apagarMemorias: false }, identity, async () => null, read)
    expect(summary).toBe('Resetar conversa do contato: Fulano\nNúmero: Comercial (+55 11 90000-0001)\nMensagens apagadas: 12\nApagar também as memórias do contato: não')
    expect(await describeAction(reset, { contactId: CT, numero: N1, apagarMemorias: true }, identity, async () => null, read)).toContain('Apagar também as memórias do contato: sim (4 memórias)')
    // Memórias que saem sozinhas (último número com histórico ou todos) aparecem mesmo sem apagarMemorias.
    expect(await describeAction(reset, { contactId: CT, numero: 'todos' }, identity, async () => null, read)).toBe(
      'Resetar conversa do contato: Fulano\nNúmero: Todos os números\nMensagens apagadas: 12\nApagar também as memórias do contato: sim (4 memórias)',
    )
    expect(summary).not.toMatch(/[a-f0-9]{24}/i)
    expect(read).toHaveBeenCalledWith(expect.objectContaining({ name: 'atendimento_conversa_reset_opcoes' }), expect.objectContaining({ contactId: CT }), identity)
    // Empresa com um número só: reset total, com as mensagens de todas as conversas e as memórias.
    const single = async () => ({ contato: { nome: 'Fulano' }, precisaNumero: false, numeros: [{ numero: N1, rotulo: 'Comercial', numeroExibicao: null, mensagens: 7, apagaMemorias: true }], memorias: { quantidade: 1 } })
    expect(await describeAction(reset, { contactId: CT }, identity, async () => null, single)).toBe(
      'Resetar conversa do contato: Fulano\nMensagens apagadas: 7\nApagar também as memórias do contato: sim (1 memória)',
    )
    // Leitura indisponível: só o título e o que não depende dela, nunca o id.
    expect(await describeAction(reset, { contactId: CT, numero: 'todos' }, identity, async () => null, async () => null)).toBe('Resetar conversa do contato\nNúmero: Todos os números')
    expect(await describeAction(reset, { contactId: CT, numero: N1 }, identity, async () => null, async () => null)).toBe('Resetar conversa do contato')
  })
})
