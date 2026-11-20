import { describe, expect, it } from 'vitest'
import { analysisWindows, isConsultable, knowledgeFileType, knowledgeStatusOf, matchModelProducts, pageBatches, pageChunks, sheetChunks, sheetDataRows, splitText } from '@/features/sales-agent/knowledge/utils'
import { suggestionFingerprint } from '@/features/sales-agent/knowledge/suggestion-extraction'

const doc = (ativo: boolean, estado: 'pendente' | 'lendo' | 'analisando' | 'pronta' | 'erro') => ({ ativo, leitura: { estado } })

describe('status do documento (ativo + andamento da leitura)', () => {
  it('leitura em andamento é "Processando", mesmo inativo; erro vem antes do liga/desliga', () => {
    expect(knowledgeStatusOf(doc(true, 'pendente'))).toBe('processando')
    expect(knowledgeStatusOf(doc(false, 'lendo'))).toBe('processando')
    expect(knowledgeStatusOf(doc(true, 'analisando'))).toBe('processando')
    expect(knowledgeStatusOf(doc(true, 'erro'))).toBe('erro')
    expect(knowledgeStatusOf(doc(true, 'pronta'))).toBe('ativo')
    expect(knowledgeStatusOf(doc(false, 'pronta'))).toBe('inativo')
  })

  it('o agente só consulta documento ativo e lido', () => {
    expect(isConsultable(doc(true, 'pronta'))).toBe(true)
    expect(isConsultable(doc(false, 'pronta'))).toBe(false)
    expect(isConsultable(doc(true, 'lendo'))).toBe(false)
    expect(isConsultable(doc(true, 'erro'))).toBe(false)
  })
})

describe('formato pela extensão (o tipo enviado pelo navegador não vale)', () => {
  it('aceita PDF, imagem, Word, texto e planilha; recusa o resto', () => {
    expect(knowledgeFileType('Folheteria Michelin.PDF')).toEqual({ formato: 'pdf', mimeType: 'application/pdf' })
    expect(knowledgeFileType('foto.jpeg')?.formato).toBe('imagem')
    expect(knowledgeFileType('tabela.csv')).toEqual({ formato: 'planilha', mimeType: 'text/csv' })
    expect(knowledgeFileType('manual.docx')?.formato).toBe('docx')
    expect(knowledgeFileType('planilha.xls')).toBeNull()
    expect(knowledgeFileType('script.exe')).toBeNull()
    expect(knowledgeFileType('sem-extensao')).toBeNull()
  })
})

describe('trechos pesquisáveis', () => {
  it('Markdown do lote do PDF vira trechos com a página de origem', () => {
    const chunks = pageChunks('<<<PÁGINA 11>>>\n# X Multi Z\nRodoviário\n<<<PÁGINA 12>>>\nTabela de medidas', 11)
    expect(chunks).toEqual([
      { origem: 'Página 11', texto: '# X Multi Z\nRodoviário' },
      { origem: 'Página 12', texto: 'Tabela de medidas' },
    ])
  })

  it('sem marcador, o lote fica com a primeira página dele', () => {
    expect(pageChunks('Conteúdo sem marcador', 21)).toEqual([{ origem: 'Página 21', texto: 'Conteúdo sem marcador' }])
  })

  it('divide pelos parágrafos sem passar do tamanho', () => {
    const text = Array.from({ length: 10 }, (_, index) => `Parágrafo ${index} ${'x'.repeat(80)}`).join('\n\n')
    const pieces = splitText(text, 300)
    expect(pieces.length).toBeGreaterThan(1)
    expect(pieces.every((piece) => piece.length <= 300)).toBe(true)
    expect(pieces.join('\n\n')).toBe(text)
  })

  it('planilha: cada linha com o cabeçalho, linhas vazias fora, origem pelas linhas', () => {
    const sheets = [{ nome: 'Aplicação', linhas: [['Modelo', 'Aplicação'], ['X Multi Z', 'Rodoviário'], ['', ''], ['X Works', 'Misto']] }]
    expect(sheetDataRows(sheets)).toBe(2)
    expect(sheetChunks(sheets, 20)).toEqual([{ origem: 'Linhas 2–4', texto: 'Modelo: X Multi Z | Aplicação: Rodoviário\nModelo: X Works | Aplicação: Misto' }])
  })

  it('lotes de 10 páginas', () => {
    expect(pageBatches(23, 10)).toEqual([[1, 10], [11, 20], [21, 23]])
  })

  it('janelas da análise guardam trechos inteiros', () => {
    const chunks = [{ texto: 'a'.repeat(60) }, { texto: 'b'.repeat(60) }, { texto: 'c'.repeat(10) }]
    expect(analysisWindows(chunks, 100).map((window) => window.length)).toEqual([1, 2])
  })
})

describe('impressão digital e casamento modelo → produto', () => {
  it('a mesma sugestão (sem acento/caixa) colide; outra não', () => {
    expect(suggestionFingerprint('familia', 'Pneus de Carga')).toBe(suggestionFingerprint('familia', 'pneus de  carga'))
    expect(suggestionFingerprint('familia', 'Pneus de Carga')).not.toBe(suggestionFingerprint('ficha', 'Pneus de Carga'))
  })

  it('todas as palavras do modelo precisam estar no nome ou no SKU', () => {
    const products = [
      { nome: 'Pneu Michelin X Multi Z 295/80R22.5', sku: 'MIC-1' },
      { nome: 'Pneu Michelin X Multi Z 275/80R22.5', sku: 'MIC-2' },
      { nome: 'Pneu Michelin X Works 295/80R22.5', sku: 'MIC-3' },
    ]
    expect(matchModelProducts('X Multi Z', products).map((product) => product.sku)).toEqual(['MIC-1', 'MIC-2'])
    expect(matchModelProducts('X Multi D', products)).toEqual([])
    expect(matchModelProducts('MIC-3', products).map((product) => product.sku)).toEqual(['MIC-3'])
  })
})
