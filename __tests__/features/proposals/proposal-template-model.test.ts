import { describe, expect, it } from 'vitest'
import { Types } from 'mongoose'
import { ProposalTemplate } from '@/lib/db/models/ProposalTemplate'

const base = {
  companyId: new Types.ObjectId(),
  categoryId: new Types.ObjectId(),
  filialId: null,
  nome: 'Proposta padrão',
  texto: 'Olá, {{contato.nome}}\n{{itens}}',
}

describe('modelo de proposta no banco', () => {
  it('modelo novo não exige validade nem condições de pagamento (informadas em cada proposta, D1)', () => {
    const doc = new ProposalTemplate(base)
    expect(doc.validateSync()).toBeUndefined()
    expect(doc.pagamento).toBe('')
    expect(doc.validadeDias).toBeNull()
  })

  it('condições de pagamento vazias continuam aceitas nos modelos antigos', () => {
    const doc = new ProposalTemplate({ ...base, validadeDias: 7, pagamento: '' })
    expect(doc.validateSync()).toBeUndefined()
  })

  it('condições de pagamento acima de 300 caracteres continuam recusadas', () => {
    const doc = new ProposalTemplate({ ...base, pagamento: 'x'.repeat(301) })
    expect(doc.validateSync()?.errors.pagamento).toBeDefined()
  })
})
