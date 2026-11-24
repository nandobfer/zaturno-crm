import { describe, expect, it } from 'vitest'
import { evaluateStartContact, type StartContactRuleInput } from '@/features/conversations/utils/start-conversation-rules'
import { initialFlowState, maxReachableStep, newConversationReducer, type FlowClient } from '@/features/conversations/hooks/useNewConversationFlow'

const NOW = new Date('2026-10-14T12:00:00Z')
const hoursFromNow = (hours: number) => new Date(NOW.getTime() + hours * 3_600_000)
const input = (over: Partial<StartContactRuleInput> = {}): StartContactRuleInput => ({ celular: '5541999990000', whatsappValido: true, optOut: false, conversa: null, podeBolsao: false, now: NOW, ...over })
const conversa = (over: Partial<NonNullable<StartContactRuleInput['conversa']>> = {}) => ({ id: 'v1', responsavel: null, responsavelNome: null, bolsao: false, janelaExpiraEm: null, ...over })

describe('regra de cada contato na Nova conversa', () => {
  it('sem WhatsApp (só fixo ou inválido) e opt-out: bloqueados com o motivo', () => {
    expect(evaluateStartContact(input({ celular: null }))).toEqual({ habilitado: false, acao: 'bloqueado', motivo: 'Sem WhatsApp — só telefone fixo' })
    expect(evaluateStartContact(input({ celular: '5545933334444', whatsappValido: false })).motivo).toBe('Sem WhatsApp — só telefone fixo')
    expect(evaluateStartContact(input({ celular: '12345678', whatsappValido: false })).motivo).toBe('Celular inválido para WhatsApp')
    expect(evaluateStartContact(input({ optOut: true }))).toMatchObject({ habilitado: false, acao: 'bloqueado', motivo: 'Contato em opt-out: não recebe mensagens' })
  })

  it('sem conversa → template; janela fechada ou nunca aberta → template na mesma conversa', () => {
    expect(evaluateStartContact(input()).acao).toBe('template')
    expect(evaluateStartContact(input({ conversa: conversa({ janelaExpiraEm: hoursFromNow(-1) }) })).acao).toBe('template')
    expect(evaluateStartContact(input({ conversa: conversa({ responsavel: 'eu' }) })).acao).toBe('template')
  })

  it('janela aberta (sem responsável ou comigo) → abre direto, sem template', () => {
    expect(evaluateStartContact(input({ conversa: conversa({ janelaExpiraEm: hoursFromNow(10) }) }))).toMatchObject({ habilitado: true, acao: 'abrir_conversa' })
    expect(evaluateStartContact(input({ conversa: conversa({ responsavel: 'eu', janelaExpiraEm: hoursFromNow(1) }) })).acao).toBe('abrir_conversa')
  })

  it('outro atendente: visível → abrir com o nome; fora do escopo → bloqueado, sem nome', () => {
    expect(evaluateStartContact(input({ conversa: conversa({ responsavel: 'outro', responsavelNome: 'Carla' }) }))).toEqual({ habilitado: true, acao: 'abrir_conversa', motivo: 'Em atendimento com Carla' })
    expect(evaluateStartContact(input({ conversa: conversa({ id: null, responsavel: 'outro' }) }))).toEqual({ habilitado: false, acao: 'bloqueado', motivo: 'Contato em atendimento por outra pessoa' })
  })

  it('Bolsão: sem conversations.bolsao bloqueia (até com a janela aberta); com ela, segue a janela', () => {
    expect(evaluateStartContact(input({ conversa: conversa({ id: null, bolsao: true, janelaExpiraEm: hoursFromNow(5) }) })).motivo).toMatch(/^Conversa no Bolsão/)
    expect(evaluateStartContact(input({ podeBolsao: true, conversa: conversa({ bolsao: true }) })).acao).toBe('template')
    expect(evaluateStartContact(input({ podeBolsao: true, conversa: conversa({ bolsao: true, janelaExpiraEm: hoursFromNow(5) }) })).acao).toBe('abrir_conversa')
  })

  it('a ordem vale: opt-out vem antes de outro responsável', () => {
    expect(evaluateStartContact(input({ optOut: true, conversa: conversa({ responsavel: 'outro', responsavelNome: 'Carla' }) })).acao).toBe('bloqueado')
  })
})

describe('estado da Nova conversa', () => {
  const client = (id: string, optOut = false): FlowClient => ({ id, nome: `Cliente ${id}`, razaoSocial: `Cliente ${id}`, documento: '', cidade: '', uf: '', optOut })
  const template = { templateId: 't1', name: 'boas_vindas', language: 'pt_BR' }
  const media = { storageKey: 'k', fileName: 'f.png', mimeType: 'image/png', fileSize: 10 }
  const filled = () => {
    let state = newConversationReducer(initialFlowState(), { type: 'client', client: client('a') })
    state = newConversationReducer(state, { type: 'step', step: 'contato' })
    state = newConversationReducer(state, { type: 'number', numberId: 'n1' })
    state = newConversationReducer(state, { type: 'contact', contact: { id: 'k1', nome: 'Maria' } })
    state = newConversationReducer(state, { type: 'step', step: 'template' })
    state = newConversationReducer(state, { type: 'template', template })
    state = newConversationReducer(state, { type: 'variable', key: 'body.1', source: { tipo: 'contato', campo: 'nome' } })
    return newConversationReducer(state, { type: 'media', media })
  }

  it('voltar (botão ou stepper) não descarta cliente, contato, template nem o mapa', () => {
    let state = newConversationReducer(filled(), { type: 'back' })
    state = newConversationReducer(state, { type: 'step', step: 'cliente' })
    expect(state.step).toBe('cliente')
    expect(state.client?.id).toBe('a')
    expect(state.contact?.id).toBe('k1')
    expect(state.draft).toMatchObject({ templateId: 't1', variaveis: { 'body.1': { tipo: 'contato', campo: 'nome' } }, midiaCabecalho: media })
    expect(newConversationReducer(state, { type: 'back' })).toBe(state)
  })

  it('stepper: só vai até a etapa alcançada (cliente fora de opt-out → Contato; com contato → Template)', () => {
    expect(maxReachableStep(initialFlowState())).toBe(0)
    expect(maxReachableStep({ client: client('a', true), contact: null })).toBe(0)
    expect(maxReachableStep({ client: client('a'), contact: null })).toBe(1)
    expect(maxReachableStep({ client: client('a'), contact: { id: 'k1', nome: 'Maria' }, numberId: null })).toBe(1)
    expect(maxReachableStep(filled())).toBe(2)
    const start = initialFlowState()
    expect(newConversationReducer(start, { type: 'step', step: 'template' })).toBe(start)
  })

  it('trocar o cliente limpa contato e template; trocar o contato mantém o mapa, mas o arquivo (da conversa anterior) sai', () => {
    const otherContact = newConversationReducer(filled(), { type: 'contact', contact: { id: 'k2', nome: 'João' } })
    expect(otherContact.draft).toMatchObject({ templateId: 't1', variaveis: { 'body.1': { tipo: 'contato', campo: 'nome' } }, midiaCabecalho: null })
    expect(newConversationReducer(filled(), { type: 'client', client: client('a') }).contact?.id).toBe('k1')
    expect(newConversationReducer(filled(), { type: 'client', client: client('b') })).toMatchObject({ contact: null, draft: null })
  })

  it('ZC-37: trocar o número de WhatsApp recomeça contato e template e volta à etapa Contato; a primeira escolha só grava', () => {
    const first = newConversationReducer(initialFlowState(client('a')), { type: 'number', numberId: 'n1' })
    expect(first).toMatchObject({ numberId: 'n1', step: 'contato' })
    const changed = newConversationReducer(filled(), { type: 'number', numberId: 'n2' })
    expect(changed).toMatchObject({ numberId: 'n2', contact: null, draft: null, step: 'contato' })
    const same = filled()
    expect(newConversationReducer(same, { type: 'number', numberId: 'n1' })).toBe(same)
  })

  it('escolher o mesmo template mantém o mapa; desfazer a escolha limpa', () => {
    expect(newConversationReducer(filled(), { type: 'template', template }).draft?.variaveis).toEqual({ 'body.1': { tipo: 'contato', campo: 'nome' } })
    expect(newConversationReducer(filled(), { type: 'template', template: null }).draft).toBeNull()
  })

  it('aberto pela ficha começa na etapa Contato, com o contato pedido', () => {
    expect(initialFlowState(client('a'), { id: 'k1', nome: 'Maria' })).toMatchObject({ step: 'contato', contact: { id: 'k1' } })
    expect(initialFlowState()).toMatchObject({ step: 'cliente', client: null })
  })
})
