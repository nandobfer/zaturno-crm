import { describe, expect, it } from 'vitest'
import { clientContact, recipientReason, reasonSource } from '@/features/campaigns/utils/recipient-contact'

const now = new Date('2026-10-06T15:00:00Z')
const hoursAgo = (hours: number) => new Date(now.getTime() - hours * 3_600_000)

describe('contato do cliente na campanha', () => {
  it('motivo pelo código de erro da Meta; sem código ou código desconhecido é "Outros motivos"', () => {
    const failed = (metaCode: number | null) => recipientReason({ status: 'falha', enviadoEm: null, falha: { metaCode } }, now, 24)
    expect(failed(131026)).toBe('sem_whatsapp')
    expect([131049, 131048, 131056, 130429].map(failed)).toEqual(['limite_meta', 'limite_meta', 'limite_meta', 'limite_meta'])
    expect(failed(131050)).toBe('opt_out_marketing')
    expect(failed(null)).toBe('outros')
    expect(failed(999)).toBe('outros')
  })

  it('enviado sem entrega vira "não entregue" depois do prazo configurado pela empresa', () => {
    const sent = (hours: number, prazo: number) => recipientReason({ status: 'enviado', enviadoEm: hoursAgo(hours) }, now, prazo)
    expect(sent(10, 24)).toBe('aguardando_entrega')
    expect(sent(30, 24)).toBe('nao_entregue')
    // Prazo menor (ex.: 6 h) muda a classificação do mesmo envio.
    expect(sent(10, 6)).toBe('nao_entregue')
    expect(recipientReason({ status: 'pendente', enviadoEm: null }, now, 24)).toBe('fila')
  })

  it('contatado = entregue ou lida em ao menos um contato; o dia do contato é o do envio entregue', () => {
    const contact = clientContact(
      [
        { status: 'falha', enviadoEm: null, falha: { metaCode: 131026 } },
        { status: 'lida', enviadoEm: hoursAgo(5), respondeuEm: hoursAgo(1) },
      ],
      now,
      24,
    )
    expect(contact).toMatchObject({ contatado: true, motivo: null, lida: true, contatoEm: hoursAgo(5), respondeuEm: hoursAgo(1) })
  })

  it('sem contato: vale o motivo mais promissor entre os contatos do cliente', () => {
    const contact = clientContact(
      [
        { status: 'falha', enviadoEm: null, falha: { metaCode: 131026 } },
        { status: 'pendente', enviadoEm: null },
      ],
      now,
      24,
    )
    expect(contact).toMatchObject({ contatado: false, motivo: 'fila', contatoEm: null })
  })

  it('a origem do motivo mostra os códigos da Meta e o prazo da empresa', () => {
    expect(reasonSource('limite_meta', 24)).toBe('Meta · erro 130429, 131048, 131049, 131056')
    expect(reasonSource('nao_entregue', 12)).toContain('12 h')
  })
})
