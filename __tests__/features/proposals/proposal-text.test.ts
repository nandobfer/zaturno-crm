import { describe, expect, it } from 'vitest'
import { DEFAULT_PROPOSAL_TEXT } from '@/features/proposals/constants'
import { proposalEmitSchema, proposalSendSchema, proposalTemplateSchema } from '@/features/proposals/schemas'
import { brDate, economyPhrase, fillLine, formatProposalNumber, proposalBlocks, proposalFileName, proposalVariables } from '@/features/proposals/utils/proposal-text'

const vars = proposalVariables({
  contatoNome: 'Marcos Oliveira',
  clienteNome: 'Auto Center Bom Jesus Ltda',
  clienteDocumento: '12.345.678/0001-90',
  empresaNome: 'Órbita Pneus',
  filialNome: 'Maringá Centro',
  vendedor: { nome: 'Ana Ribeiro', telefone: '(44) 99644-1020', email: 'ana@exemplo.com' },
  clienteNomeFantasia: 'Bom Jesus',
  clienteCidade: 'Maringá',
  clienteUf: 'PR',
  responsavelNome: 'Carlos Lima',
  numero: '000124',
  total: 1775.64,
  economia: 0,
  pagamento: 'PIX com 5% de desconto',
  validaAte: new Date('2026-10-15T15:00:00Z'),
  emitidaEm: new Date('2026-10-08T15:00:00Z'),
})

describe('texto da proposta (prévia e PDF usam o mesmo)', () => {
  it('preenche as variáveis e troca {{itens}} sozinho na linha pela tabela', () => {
    const blocks = proposalBlocks('Olá, {{contato.nome}}!\n\n{{itens}}\n\nTotal: {{total}}\nVálida até {{validade}}.', vars)
    expect(blocks).toEqual([
      { kind: 'paragraph', lines: ['Olá, Marcos Oliveira!'] },
      { kind: 'items' },
      { kind: 'paragraph', lines: [`Total: ${(1775.64).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}`, 'Válida até 15/10/2026.'] },
    ])
  })

  it('linha que só tinha variável vazia some (economia sem oferta); variável desconhecida fica como foi escrita', () => {
    expect(fillLine('{{economia}}', vars)).toBeNull()
    expect(fillLine('Código {{cupom}}', vars)).toBe('Código {{cupom}}')
    expect(proposalBlocks('Total\n{{economia}}\nFim', vars)).toEqual([{ kind: 'paragraph', lines: ['Total', 'Fim'] }])
  })

  it('o texto padrão monta saudação, tabela, condições e assinatura', () => {
    const blocks = proposalBlocks(DEFAULT_PROPOSAL_TEXT, vars)
    expect(blocks.filter((block) => block.kind === 'items')).toHaveLength(1)
    expect(JSON.stringify(blocks)).toContain('Ana Ribeiro · (44) 99644-1020')
    expect(JSON.stringify(blocks)).not.toContain('{{')
  })

  it('número com 6 dígitos, nome do arquivo por versão, data no fuso de Brasília e frase de economia', () => {
    expect(formatProposalNumber(124)).toBe('000124')
    expect(proposalFileName('000124', 2)).toBe('Proposta-000124-v2.pdf')
    expect(proposalFileName('000124', 1, 'Orçamento técnico')).toBe('Orcamento-tecnico-000124-v1.pdf')
    expect(brDate(new Date('2026-10-09T02:00:00Z'))).toBe('08/10/2026')
    expect(economyPhrase(0)).toBe('')
    expect(economyPhrase(60)).toContain('Você economiza')
  })

  it('modelo exige {{itens}} e a categoria; validade e pagamento saem do modelo (D1)', () => {
    const base = { nome: 'Padrão', categoryId: 'ca0000000000000000000001', filialId: null, texto: 'Olá\n{{itens}}' }
    expect(proposalTemplateSchema.safeParse(base).success).toBe(true)
    expect(proposalTemplateSchema.safeParse({ ...base, texto: 'Sem itens' }).success).toBe(false)
    expect(proposalTemplateSchema.safeParse({ ...base, categoryId: undefined }).success).toBe(false)
    expect(proposalSendSchema.safeParse({ contactId: 'x' }).success).toBe(false)
  })

  it('na geração, validade (1 a 365) e condições de pagamento (até 300) são obrigatórias (D1)', () => {
    const base = { quoteId: 'b0000000000000000000000b', templateId: 'e0000000000000000000000e', texto: 'Olá\n{{itens}}', validadeDias: 7, pagamento: 'PIX' }
    expect(proposalEmitSchema.safeParse(base).success).toBe(true)
    expect(proposalEmitSchema.safeParse({ ...base, pagamento: '' }).success).toBe(false)
    expect(proposalEmitSchema.safeParse({ ...base, pagamento: undefined }).success).toBe(false)
    expect(proposalEmitSchema.safeParse({ ...base, validadeDias: undefined }).success).toBe(false)
    expect(proposalEmitSchema.safeParse({ ...base, validadeDias: 0 }).success).toBe(false)
    expect(proposalEmitSchema.safeParse({ ...base, validadeDias: 366 }).success).toBe(false)
    expect(proposalEmitSchema.safeParse({ ...base, pagamento: 'x'.repeat(301) }).success).toBe(false)
  })

  it('variáveis novas do SourcePicker: nome fantasia, cidade, UF, primeiro nome e vendedor do cliente', () => {
    expect(fillLine('{{cliente.nomeFantasia}} · {{cliente.cidade}}/{{cliente.uf}}', vars)).toBe('Bom Jesus · Maringá/PR')
    expect(fillLine('Oi, {{contato.primeiroNome}}! Fala {{responsavel.vendedor}}.', vars)).toBe('Oi, Marcos! Fala Carlos Lima.')
    expect(fillLine('{{cliente.nome}} {{vendedor.nome}}', vars)).toBe('Auto Center Bom Jesus Ltda Ana Ribeiro')
  })
})
