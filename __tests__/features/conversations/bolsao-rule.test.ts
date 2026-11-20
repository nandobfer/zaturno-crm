import { describe, expect, it } from 'vitest'
import { resolveConversationOwner, type OwnerRuleInput } from '@/features/conversations/utils/bolsao'

const base: OwnerRuleInput = { clientId: 'cl1', situacao: 'ativo', vendedorId: 'v1', vendedorElegivel: true }
const rule = (over: Partial<OwnerRuleInput> = {}) => resolveConversationOwner({ ...base, ...over })

describe('regra da carteira (Bolsão)', () => {
  it('contato não identificado vai ao Bolsão', () => {
    expect(rule({ clientId: null, situacao: null, vendedorId: null })).toEqual({ tipo: 'bolsao', motivo: 'nao_identificado' })
  })

  it('cliente inativo fora de campanha vai ao Bolsão com ou sem vendedor', () => {
    expect(rule({ situacao: 'inativo' })).toEqual({ tipo: 'bolsao', motivo: 'inativo' })
    expect(rule({ situacao: 'inativo', vendedorId: null })).toEqual({ tipo: 'bolsao', motivo: 'inativo' })
  })

  it('envio de campanha (issue #245): inativo e sem compra vão ao responsável do destinatário, como os demais', () => {
    expect(rule({ situacao: 'inativo', candidatoId: 'r1', candidatoElegivel: true })).toEqual({ tipo: 'atribuir', userId: 'r1', motivo: 'rodizio' })
    expect(rule({ situacao: 'inativo', candidatoId: 'v1', candidatoElegivel: true })).toEqual({ tipo: 'atribuir', userId: 'v1', motivo: 'carteira' })
    expect(rule({ situacao: 'sem_compra', candidatoId: 'v1', candidatoElegivel: true })).toEqual({ tipo: 'atribuir', userId: 'v1', motivo: 'carteira' })
    // Responsável indisponível continua indo ao Bolsão.
    expect(rule({ situacao: 'inativo', candidatoId: 'r1', candidatoElegivel: false })).toEqual({ tipo: 'bolsao', motivo: 'vendedor_inelegivel' })
  })

  it('reserva vencida (issue #245): a conversa fica no Bolsão até alguém assumir, mesmo com vendedor elegível', () => {
    expect(rule({ reservaVencida: true })).toEqual({ tipo: 'bolsao', motivo: 'reserva_vencida' })
    // Um novo envio de campanha com responsável decide de novo.
    expect(rule({ reservaVencida: true, candidatoId: 'r1', candidatoElegivel: true })).toEqual({ tipo: 'atribuir', userId: 'r1', motivo: 'rodizio' })
  })

  it.each(['ativo', 'em_risco', 'sem_compra'] as const)('cliente %s com vendedor elegível é atribuído ao vendedor da carteira', (situacao) => {
    expect(rule({ situacao })).toEqual({ tipo: 'atribuir', userId: 'v1', motivo: 'carteira' })
  })

  it('cliente sem vendedor vai ao Bolsão em qualquer situação não inativa', () => {
    expect(rule({ vendedorId: null, vendedorElegivel: false })).toEqual({ tipo: 'bolsao', motivo: 'sem_vendedor' })
    expect(rule({ situacao: 'sem_compra', vendedorId: null, vendedorElegivel: false })).toEqual({ tipo: 'bolsao', motivo: 'sem_vendedor' })
  })

  it('vendedor não elegível (desativado, fora da filial ou sem assumir) manda ao Bolsão', () => {
    expect(rule({ vendedorElegivel: false })).toEqual({ tipo: 'bolsao', motivo: 'vendedor_inelegivel' })
  })

  it('campanha: responsável do destinatário elegível recebe a conversa (rodízio ou carteira)', () => {
    expect(rule({ candidatoId: 'r1', candidatoElegivel: true })).toEqual({ tipo: 'atribuir', userId: 'r1', motivo: 'rodizio' })
    expect(rule({ candidatoId: 'v1', candidatoElegivel: true })).toEqual({ tipo: 'atribuir', userId: 'v1', motivo: 'carteira' })
    expect(rule({ vendedorId: null, candidatoId: 'r1', candidatoElegivel: true })).toEqual({ tipo: 'atribuir', userId: 'r1', motivo: 'rodizio' })
  })

  it('campanha: responsável do destinatário não elegível manda ao Bolsão', () => {
    expect(rule({ candidatoId: 'r1', candidatoElegivel: false })).toEqual({ tipo: 'bolsao', motivo: 'vendedor_inelegivel' })
  })

  it('conversa que entrou no Bolsão por sem compra (regra anterior, issue #5) fica lá; ativo e em risco vão ao vendedor', () => {
    expect(rule({ campanha: true, situacao: 'sem_compra' })).toEqual({ tipo: 'bolsao', motivo: 'sem_compra' })
    expect(rule({ campanha: true, situacao: 'ativo' })).toEqual({ tipo: 'atribuir', userId: 'v1', motivo: 'carteira' })
    expect(rule({ campanha: true, situacao: 'em_risco' })).toEqual({ tipo: 'atribuir', userId: 'v1', motivo: 'carteira' })
    expect(rule({ campanha: true, situacao: 'ativo', vendedorId: null, vendedorElegivel: false })).toEqual({ tipo: 'bolsao', motivo: 'sem_vendedor' })
    expect(rule({ campanha: true, situacao: 'inativo' })).toEqual({ tipo: 'bolsao', motivo: 'inativo' })
  })
})
