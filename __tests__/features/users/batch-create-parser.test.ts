import { describe, expect, it } from 'vitest'
import { countByStatus, parseBatchLine, parseBatchList, removeLine, validateBatchLines } from '@/features/users/utils/batch-create-parser'

describe('leitura da lista do cadastro em lote', () => {
  it('aceita Outlook, TAB do Excel, ponto e vírgula, vírgula e espaço, com o celular', () => {
    expect(parseBatchLine('Ana Souza <Ana.Souza@X.com> (44) 99999-0001')).toEqual({ nome: 'Ana Souza', email: 'ana.souza@x.com', telefone: '(44) 99999-0001' })
    expect(parseBatchLine('Bruno Lima\tbruno@x.com\t44999990002')).toEqual({ nome: 'Bruno Lima', email: 'bruno@x.com', telefone: '44999990002' })
    expect(parseBatchLine('Carla Dias; carla@x.com; (44) 99999-0003')).toEqual({ nome: 'Carla Dias', email: 'carla@x.com', telefone: '(44) 99999-0003' })
    expect(parseBatchLine('Davi Reis, davi@x.com, +55 44 99999-0004')).toEqual({ nome: 'Davi Reis', email: 'davi@x.com', telefone: '+55 44 99999-0004' })
    expect(parseBatchLine('Eva Melo eva@x.com (44) 99999-0005')).toEqual({ nome: 'Eva Melo', email: 'eva@x.com', telefone: '(44) 99999-0005' })
  })

  it('colunas em outra ordem, aspas, colunas vazias do Excel e nome com vírgula', () => {
    expect(parseBatchLine('fabio@x.com\t44999990006\tFábio Nunes\t\t')).toEqual({ nome: 'Fábio Nunes', email: 'fabio@x.com', telefone: '44999990006' })
    expect(parseBatchLine('"Gil Porto"; "gil@x.com"; "44999990007"')).toEqual({ nome: 'Gil Porto', email: 'gil@x.com', telefone: '44999990007' })
    expect(parseBatchLine('Silva, João, joao@x.com, 44999990008')).toEqual({ nome: 'Silva, João', email: 'joao@x.com', telefone: '44999990008' })
  })

  it('linha sem celular sai com o celular vazio (a validação acusa)', () => {
    expect(parseBatchLine('Ana Souza <ana@x.com>')).toEqual({ nome: 'Ana Souza', email: 'ana@x.com', telefone: '' })
    expect(parseBatchLine('Ana Souza; ana@x.com')).toEqual({ nome: 'Ana Souza', email: 'ana@x.com', telefone: '' })
  })

  it('numera as linhas do texto e pula as vazias', () => {
    const lines = parseBatchList('Ana; ana@x.com; 44999990001\r\n\n  \nBia; bia@x.com; 44999990002')
    expect(lines.map((line) => [line.linha, line.email])).toEqual([
      [1, 'ana@x.com'],
      [4, 'bia@x.com'],
    ])
  })
})

describe('validação das linhas', () => {
  it('marca inválidos (e-mail, nome, celular) e repetidos; o resto vai ser cadastrado com o celular em E.164', () => {
    const rows = validateBatchLines(
      parseBatchList(
        [
          'Ana Souza; ana@x.com; (44) 99999-0001',
          'Nome; Email; Telefone',
          'Bruno; bruno@; 44999990002',
          'A; a@x.com; 44999990003',
          'Carla Dias; carla@x.com',
          'Davi Reis; davi@x.com; (44) 3222-1111',
          'Ana de Novo; ANA@x.com; 44999990009',
          'Eva Melo; eva@x.com; 44 99999 0001',
        ].join('\n'),
      ),
    )
    expect(rows.map((row) => [row.linha, row.situacao, row.motivo])).toEqual([
      [1, 'cadastrar', null],
      [2, 'invalido', 'Linha sem e-mail'],
      [3, 'invalido', 'E-mail inválido'],
      [4, 'invalido', 'Nome: Informe ao menos 2 caracteres'],
      [5, 'invalido', 'Linha sem celular'],
      [6, 'invalido', 'Celular inválido'],
      [7, 'repetido', 'Repetido (linha 1)'],
      [8, 'repetido', 'Celular repetido na lista (linha 1)'],
    ])
    expect(rows[0]!.telefone).toBe('5544999990001')
    expect(countByStatus(rows)).toEqual({ cadastrar: 1, cadastrado: 0, invalido: 5, repetido: 2 })
  })

  it('tirar uma linha da revisão remove pela numeração do texto colado', () => {
    expect(removeLine('a\nb\n\nc', 2)).toBe('a\n\nc')
    expect(removeLine('a\r\nb', 1)).toBe('b')
  })
})
