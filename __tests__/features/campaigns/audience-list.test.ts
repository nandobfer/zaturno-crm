import { describe, expect, it } from 'vitest'
import { classifyAudienceList, documentFromRow } from '@/features/campaigns/utils/audience-list'

const CNPJ = '12345678000190'
const CPF = '12345678901'
const clients = new Map([
  [CNPJ, { id: 'c1', razaoSocial: 'Fazenda Sol' }],
  [CPF, { id: 'c2', razaoSocial: 'João da Silva' }],
  ['98765432000110', { id: 'c3', razaoSocial: 'Outra Filial' }],
])

describe('lista de clientes importada (prévia)', () => {
  it('classifica cada linha: encontrado, repetido, não encontrado, fora da carteira/filial e inválido', () => {
    const result = classifyAudienceList(
      [
        { linha: 2, documento: '12.345.678/0001-90' },
        { linha: 3, documento: CNPJ },
        { linha: 4, documento: '111.444.777-35' },
        { linha: 5, documento: '98.765.432/0001-10' },
        { linha: 6, documento: '123' },
        { linha: 7, documento: '123.456.789-01' },
      ],
      clients,
      new Set(['c1', 'c2']),
    )
    expect(result.linhas.map((row) => row.status)).toEqual(['encontrado', 'repetido', 'nao_encontrado', 'fora_escopo', 'invalido', 'encontrado'])
    expect(result.encontrados).toBe(2)
    expect(result.linhas[0]).toMatchObject({ documento: CNPJ, cliente: { id: 'c1' } })
    expect(result.linhas[1]!.cliente).toBeNull()
  })

  it('lê a coluna CNPJ/CPF (ou Documento) e completa os zeros perdidos em célula numérica', () => {
    expect(documentFromRow({ cnpj_cpf: '12.345.678/0001-90' })).toBe('12.345.678/0001-90')
    expect(documentFromRow({ documento: 1234567890 })).toBe('01234567890')
    expect(documentFromRow({ cnpj: 2345678000190 })).toBe('02345678000190')
    expect(documentFromRow({ cliente_opcional: 'X' })).toBe('')
  })
})
