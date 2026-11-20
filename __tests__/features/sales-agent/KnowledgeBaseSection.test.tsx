/** @vitest-environment happy-dom */

import React from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { framerMotionMock } from '../../helpers/framer-motion'
import type { KnowledgeBaseDto, KnowledgeDocumentDto, KnowledgeSuggestionDto } from '@/features/sales-agent/knowledge/types'

const mocks = vi.hoisted(() => ({ base: null as KnowledgeBaseDto | null, toggle: vi.fn(), remove: vi.fn(), retry: vi.fn() }))

vi.mock('framer-motion', () => framerMotionMock())
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() } }))
vi.mock('@/features/sales-agent/hooks/useKnowledgeBase', () => ({
  useKnowledgeRealtime: vi.fn(),
  useKnowledgeBase: () => ({ data: mocks.base, isLoading: false, isError: false, refetch: vi.fn() }),
  useToggleKnowledgeDocument: () => ({ mutate: mocks.toggle }),
  useDeleteKnowledgeDocument: () => ({ mutate: mocks.remove, isPending: false }),
  useRetryKnowledgeDocument: () => ({ mutate: mocks.retry, isPending: false, variables: undefined }),
}))
vi.mock('@/features/sales-agent/components/settings/knowledge-base/AddDocumentDialog', () => ({ AddDocumentDialog: () => null }))
vi.mock('@/features/sales-agent/components/settings/knowledge-base/SuggestionsReviewDialog', () => ({ SuggestionsReviewDialog: () => null }))

import { KnowledgeBaseSection } from '@/features/sales-agent/components/settings/knowledge-base/KnowledgeBaseSection'
import { AttributeSuggestionsTab } from '@/features/sales-agent/components/settings/knowledge-base/AttributeSuggestionsTab'
import { FamilySuggestions } from '@/features/sales-agent/components/settings/knowledge-base/FamilyCardSuggestions'
import { SubstituteAttributesField } from '@/features/sales-agent/components/settings/SubstituteAttributesField'
import { fileProblem } from '@/features/sales-agent/knowledge/utils'

const doc = (patch: Partial<KnowledgeDocumentDto> = {}): KnowledgeDocumentDto => ({
  id: 'd1',
  nome: 'Folheteria Michelin',
  descricao: 'Linha de carga',
  formato: 'pdf',
  nomeArquivo: 'folheto.pdf',
  tamanho: 2048,
  enviadoEm: '2026-11-16T13:00:00.000Z',
  enviadoPor: 'Ana',
  ativo: true,
  status: 'ativo',
  leitura: { estado: 'pronta', lidas: 1, total: 1, paginas: 3, erro: null },
  sugestoesPendentes: 4,
  ...patch,
})
const base = (documentos: KnowledgeDocumentDto[], available = true): KnowledgeBaseDto => ({ documentos, limite: 30, leitura: { available, reason: available ? null : 'off' } })

beforeEach(() => {
  vi.clearAllMocks()
})

describe('bloco "Base de conhecimento"', () => {
  it('vazio: estado vazio com a ação de adicionar', () => {
    mocks.base = base([])
    render(<KnowledgeBaseSection />)
    expect(screen.getByText('Nenhum documento na base')).toBeTruthy()
    expect(screen.getAllByRole('button', { name: /Adicionar documento/ }).length).toBeGreaterThan(0)
  })

  it('linha mostra status, sugestões pendentes e o erro com "Tentar novamente"', () => {
    mocks.base = base([doc(), doc({ id: 'd2', nome: 'Tabela', status: 'erro', sugestoesPendentes: 0, leitura: { estado: 'erro', lidas: 0, total: 0, paginas: null, erro: 'O documento tem 250 páginas. O limite é 200: divida o arquivo e envie as partes.' } })])
    render(<KnowledgeBaseSection />)
    expect(screen.getByText('Ativo')).toBeTruthy()
    expect(screen.getByText('4')).toBeTruthy()
    expect(screen.getByText('O documento tem 250 páginas. O limite é 200: divida o arquivo e envie as partes.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /Tentar novamente/ }))
    expect(mocks.retry).toHaveBeenCalledWith('d2')
  })

  it('excluir pede a confirmação com o texto da issue', () => {
    mocks.base = base([doc()])
    render(<KnowledgeBaseSection />)
    fireEvent.click(screen.getByRole('button', { name: 'Excluir Folheteria Michelin' }))
    expect(screen.getByText('Excluir o documento Folheteria Michelin? O agente deixa de consultá-lo. Fichas, famílias e atributos já aceitos continuam.')).toBeTruthy()
    expect(mocks.remove).not.toHaveBeenCalled()
  })

  it('sem a IA de leitura, o envio fica desabilitado com o aviso', () => {
    mocks.base = base([], false)
    render(<KnowledgeBaseSection />)
    expect(screen.getByText(/A leitura de documentos está indisponível/)).toBeTruthy()
    expect((screen.getByRole('button', { name: /Adicionar documento/ }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('arquivo escolhido é conferido com as mesmas mensagens da API', () => {
    expect(fileProblem(new File(['x'], 'planilha.xls'))).toBe('Formato não aceito. Envie PDF, imagem, Word, texto ou planilha.')
    expect(fileProblem(new File(['x'], 'folheto.pdf'))).toBeNull()
  })
})

describe('aba Atributos da revisão', () => {
  const rows: KnowledgeSuggestionDto[] = [
    { id: 's1', tipo: 'atributo', familia: null, produto: null, atributo: { chave: null, rotulo: 'Tipo de piso' }, valor: null, dados: { tipo: 'lista', opcoes: ['Liso'] }, trecho: '', aguardaAtributo: false },
    { id: 's2', tipo: 'valor', familia: null, produto: { id: 'p1', nome: 'Pneu X', sku: 'A1' }, atributo: { chave: null, rotulo: 'Tipo de piso' }, valor: 'Liso', dados: {}, trecho: 'piso liso', aguardaAtributo: true },
  ]

  it('sem gerenciar produtos: aparece, com os botões desabilitados e o aviso', () => {
    render(<AttributeSuggestionsTab rows={rows} canAccept={false} pending={false} onDecide={vi.fn()} />)
    expect(screen.getByText('Para decidir famílias e atributos, é preciso gerenciar Configurações › Produtos.')).toBeTruthy()
    expect(screen.getAllByRole('button', { name: /Aceitar/ }).every((button) => (button as HTMLButtonElement).disabled)).toBe(true)
  })

  it('o valor que espera o atributo novo não pode ser aceito antes dele', () => {
    const onDecide = vi.fn()
    render(<AttributeSuggestionsTab rows={rows} canAccept pending={false} onDecide={onDecide} />)
    const accepts = screen.getAllByRole('button', { name: /^Aceitar$/ }) as HTMLButtonElement[]
    expect(accepts.map((button) => button.disabled)).toEqual([false, true])
    fireEvent.click(accepts[0]!)
    expect(onDecide).toHaveBeenCalledWith(['s1'], 'aceitar')
  })
})

describe('aba Famílias da revisão', () => {
  const rows: KnowledgeSuggestionDto[] = [{ id: 'f1', tipo: 'familia', familia: 'Recapagem', produto: null, atributo: null, valor: null, dados: {}, trecho: 'linha Recapagem', aguardaAtributo: false }]

  it('sem gerenciar produtos (como "Nova família"): botões desabilitados e o aviso', () => {
    render(<FamilySuggestions rows={rows} canAccept={false} pending={false} onDecide={vi.fn()} />)
    expect(screen.getByText('Para decidir famílias e atributos, é preciso gerenciar Configurações › Produtos.')).toBeTruthy()
    expect(screen.getAllByRole('button').every((button) => (button as HTMLButtonElement).disabled)).toBe(true)
  })

  it('com a permissão, aceita a família', () => {
    const onDecide = vi.fn()
    render(<FamilySuggestions rows={rows} canAccept pending={false} onDecide={onDecide} />)
    fireEvent.click(screen.getByRole('button', { name: /Aceitar/ }))
    expect(onDecide).toHaveBeenCalledWith(['f1'], 'aceitar')
  })
})

describe('atributos que o substituto mantém', () => {
  it('liga e desliga cada atributo', () => {
    const onChange = vi.fn()
    const attributes = [
      { chave: 'medida', rotulo: 'Medida', tipo: 'lista', opcoes: [], interno: false },
      { chave: 'aplicacao', rotulo: 'Aplicação', tipo: 'lista', opcoes: [], interno: false },
    ]
    render(<SubstituteAttributesField attributes={attributes} value={['medida']} onChange={onChange} />)
    expect(screen.getByRole('button', { name: /Medida/ }).getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(screen.getByRole('button', { name: /Aplicação/ }))
    expect(onChange).toHaveBeenCalledWith(['medida', 'aplicacao'])
    fireEvent.click(screen.getByRole('button', { name: /Medida/ }))
    expect(onChange).toHaveBeenLastCalledWith([])
  })
})
