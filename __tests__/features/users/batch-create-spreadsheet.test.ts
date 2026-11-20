import { describe, expect, it } from 'vitest'
import * as XLSX from 'xlsx'
import { MAX_SHEET_LINES, readBatchSpreadsheet, sheetRowsToBatchLines } from '@/features/users/utils/batch-create-spreadsheet'
import { parseBatchList } from '@/features/users/utils/batch-create-parser'

function sheetFile(rows: unknown[][], name = 'pessoas.xlsx') {
  const workbook = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet(rows), 'Pessoas')
  return new File([XLSX.write(workbook, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer], name)
}

describe('planilha do cadastro em lote', () => {
  it('com cabeçalho, usa só as colunas Nome, E-mail e Telefone, em qualquer ordem', () => {
    const lines = sheetRowsToBatchLines([
      ['Cargo', 'E-mail', 'Celular', 'Nome Completo'],
      ['Vendedor', 'ana@x.com', '(44) 99999-0001', 'Ana Souza'],
      ['', '', '', ''],
      ['Gerente', 'bruno@x.com', '44999990002', 'Bruno Lima'],
    ])
    expect(lines).toEqual(['Ana Souza\tana@x.com\t(44) 99999-0001', 'Bruno Lima\tbruno@x.com\t44999990002'])
    expect(parseBatchList(lines.join('\n')).map((line) => [line.nome, line.email, line.telefone])).toEqual([
      ['Ana Souza', 'ana@x.com', '(44) 99999-0001'],
      ['Bruno Lima', 'bruno@x.com', '44999990002'],
    ])
  })

  it('planilha antiga, só com Nome e E-mail, continua lida (a revisão acusa a falta do celular)', () => {
    expect(sheetRowsToBatchLines([['Nome', 'E-mail'], ['Ana Souza', 'ana@x.com']])).toEqual(['Ana Souza\tana@x.com'])
  })

  it('sem cabeçalho, junta as células como colar do Excel (a primeira linha também é gente)', () => {
    expect(sheetRowsToBatchLines([['Ana Souza', 'ana@x.com', '44999990001'], ['Bruno\tLima', 'bruno@x.com']])).toEqual([
      'Ana Souza\tana@x.com\t44999990001',
      'Bruno Lima\tbruno@x.com',
    ])
  })

  it('lê o .xlsx no navegador e devolve as linhas para o campo', async () => {
    const lines = await readBatchSpreadsheet(sheetFile([['Nome', 'E-mail', 'Telefone'], ['Ana Souza', 'ana@x.com', '44999990001']]))
    expect(lines).toEqual(['Ana Souza\tana@x.com\t44999990001'])
  })

  it('recusa planilha vazia e planilha grande demais com mensagem em pt-BR', async () => {
    await expect(readBatchSpreadsheet(sheetFile([['Nome', 'E-mail', 'Telefone']]))).rejects.toThrow(/não tem nenhuma pessoa/)
    const big = Array.from({ length: MAX_SHEET_LINES + 1 }, (_, index) => [`P ${index}`, `p${index}@x.com`])
    await expect(readBatchSpreadsheet(sheetFile(big))).rejects.toThrow(/divida o arquivo/)
  })
})
