/** @vitest-environment happy-dom */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'

const mocks = vi.hoisted(() => ({
  detail: vi.fn(),
  list: vi.fn(),
  publish: vi.fn(),
  activate: vi.fn(),
  save: vi.fn(),
  status: vi.fn(),
  discard: vi.fn(),
}))

vi.mock('framer-motion', async () => (await import('../../helpers/framer-motion')).framerMotionMock())
vi.mock('@/features/layout/hooks/useUnsavedChangesGuard', () => ({
  useUnsavedChangesGuard: () => ({ guard: (action: () => void) => action(), dialog: { open: false, saving: false, onContinue: vi.fn(), onDiscard: vi.fn() } }),
}))
vi.mock('@/features/guides/hooks/useGuidesAdmin', () => ({
  useGuideDetail: () => mocks.detail(),
  useGuidesList: () => mocks.list(),
  useGuideVersion: () => ({ data: undefined, isLoading: false, isError: false }),
  useGuideRoutes: () => ({ data: [], isLoading: false }),
  useGuideCompanies: () => ({ data: [], isLoading: false }),
  useCreateGuide: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useSaveGuideDraft: () => ({ mutateAsync: mocks.save, isPending: false }),
  useDiscardGuideDraft: () => ({ mutateAsync: mocks.discard, isPending: false }),
  usePublishGuide: () => ({ mutateAsync: mocks.publish, isPending: false }),
  useActivateGuideVersion: () => ({ mutateAsync: mocks.activate, isPending: false }),
  useGuideStatus: () => ({ mutate: mocks.status, mutateAsync: mocks.status, isPending: false }),
}))

import { GuideDetailView } from '@/features/integrations/components/guides/GuideDetailView'
import { GuidesList } from '@/features/integrations/components/guides/GuidesList'
import type { GuideContent } from '@/features/guides/schemas'

const content = (texto: string): GuideContent => ({
  titulo: 'Conhecendo o dashboard',
  passos: [{ id: 'p1', titulo: 'Filtros', texto, alvos: ['dashboard.filtros', 'dashboard.abas'], pularSemAlvo: false, acoes: [] }],
})
const summary = (versao: number, notas = '') => ({ versao, publicadoEm: '2026-11-21T12:00:00.000Z', publicadoPor: 'u1', publicadoPorNome: 'Ana', notas, reexibir: versao === 2 })
const detail = (overrides: Record<string, unknown> = {}) => ({
  data: {
    id: 'g1',
    rota: '/{empresa}/dashboard',
    rotaTitulo: 'Dashboard',
    escopo: 'empresa',
    ativo: true,
    arquivado: false,
    versaoAtiva: 2,
    rev: 5,
    rascunho: null,
    rascunhoEm: null,
    vigente: { ...summary(2), conteudo: content('Escolha o período') },
    historico: [summary(2, 'texto novo'), summary(1)],
    alvosAusentes: [],
    ...overrides,
  },
  isLoading: false,
  isError: false,
  refetch: vi.fn(),
})

beforeEach(() => {
  mocks.detail.mockReturnValue(detail())
  mocks.publish.mockResolvedValue({ versao: 3, rev: 6 })
  mocks.activate.mockResolvedValue({ versao: 1, rev: 6 })
})
afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe('integração Guias — card (ZC-24)', () => {
  it('lista: tela, situação, versão e o aviso de elemento não encontrado', () => {
    mocks.list.mockReturnValue({
      data: { aviso: null, guias: [{ id: 'g1', rota: '/{empresa}/dashboard', rotaTitulo: 'Dashboard', titulo: 'Conhecendo o dashboard', ativo: true, arquivado: false, versaoAtiva: 2, publicadoEm: null, publicadoPorNome: null, temRascunho: false, alvosAusentes: 1, rev: 5 }] },
      isLoading: false,
      isError: false,
    })
    const open = vi.fn()
    render(<GuidesList situacao="todos" onSituacao={vi.fn()} canEdit={false} onOpen={open} />)
    const list = screen.getByRole('list', { name: 'Guias' })
    expect(list.textContent).toContain('/{empresa}/dashboard')
    expect(list.textContent).toContain('versão 2')
    expect(list.textContent).toContain('Ativo')
    expect(list.textContent).toContain('Elemento não encontrado')
    expect(screen.queryByRole('button', { name: /Novo guia/ })).toBeNull()
    fireEvent.click(within(list).getByRole('button'))
    expect(open).toHaveBeenCalledWith('g1')
  })

  it('sem editar: somente leitura com os destaques legíveis, sem Publicar nem Tornar ativa', () => {
    render(<GuideDetailView id="g1" canEdit={false} onBack={vi.fn()} />)
    expect(screen.getByText(/Destaca: 1\) Dashboard › filtros; 2\) Dashboard › barra de abas/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Publicar/ })).toBeNull()
    expect(screen.queryByRole('button', { name: /Tornar a versão 1 ativa/ })).toBeNull()
    expect(screen.getByRole('list', { name: 'Versões publicadas' }).textContent).toContain('Vigente')
  })

  it('aviso de elemento não encontrado lista o elemento e o passo', () => {
    mocks.detail.mockReturnValue(detail({ alvosAusentes: [{ alvo: 'dashboard.filtros', caminho: 'Dashboard › filtros', versao: 2, ultimaVez: '2026-11-22T10:00:00.000Z', vezes: 3, passos: ['Filtros'] }] }))
    render(<GuideDetailView id="g1" canEdit onBack={vi.fn()} />)
    expect(screen.getByText(/Elemento não encontrado na última verificação/)).toBeTruthy()
    expect(screen.getByText(/Dashboard › filtros \(passo Filtros\)/)).toBeTruthy()
  })

  it('editor: adiciona e remove passo; publicar com "Mostrar de novo para quem já viu"', async () => {
    render(<GuideDetailView id="g1" canEdit onBack={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: /Adicionar passo/ }))
    expect(screen.getAllByRole('group', { name: /Passo \d/ })).toHaveLength(2)
    fireEvent.click(screen.getByRole('button', { name: 'Remover o passo 2' }))
    await waitFor(() => expect(screen.getAllByRole('group', { name: /Passo \d/ })).toHaveLength(1))
    fireEvent.change(screen.getByLabelText(/^Texto/), { target: { value: 'Escolha o período e a campanha' } })
    fireEvent.click(screen.getByRole('button', { name: /^Publicar$/ }))
    const dialog = await screen.findByRole('dialog', { name: /Publicar a versão 3/ })
    fireEvent.click(within(dialog).getByRole('switch', { name: /Mostrar de novo para quem já viu/ }))
    fireEvent.click(within(dialog).getByRole('button', { name: /Publicar versão 3/ }))
    await waitFor(() => expect(mocks.publish).toHaveBeenCalledTimes(1))
    expect(mocks.publish.mock.calls[0]![0]).toMatchObject({ rev: 5, reexibir: true, conteudo: { passos: [{ texto: 'Escolha o período e a campanha', alvos: ['dashboard.filtros', 'dashboard.abas'] }] } })
  })

  it('conteúdo igual ao vigente: o aviso aparece e não publica', async () => {
    render(<GuideDetailView id="g1" canEdit onBack={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: /^Publicar$/ }))
    const dialog = await screen.findByRole('dialog', { name: /Publicar a versão 3/ })
    expect(dialog.textContent).toContain('igual')
    expect((within(dialog).getByRole('button', { name: /Publicar versão 3/ }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('regressão: a revisão sobe no servidor (ex.: ligar o guia) e o texto digitado e não salvo continua no editor', async () => {
    const view = render(<GuideDetailView id="g1" canEdit onBack={vi.fn()} />)
    const typed = 'Texto ainda não salvo'
    fireEvent.change(screen.getByLabelText(/^Texto/), { target: { value: typed } })
    mocks.detail.mockReturnValue(detail({ rev: 6, ativo: false }))
    view.rerender(<GuideDetailView id="g1" canEdit onBack={vi.fn()} />)
    await waitFor(() => expect((screen.getByLabelText(/^Texto/) as HTMLTextAreaElement).value).toBe(typed))
    expect(screen.queryByText('Este guia mudou enquanto você editava')).toBeNull()
  })

  it('o conteúdo mudou no servidor durante a edição: avisa, mantém o texto e só carrega o salvo quando a pessoa pede', async () => {
    const view = render(<GuideDetailView id="g1" canEdit onBack={vi.fn()} />)
    const typed = 'Minha versão'
    fireEvent.change(screen.getByLabelText(/^Texto/), { target: { value: typed } })
    mocks.detail.mockReturnValue(detail({ rev: 7, rascunho: content('Mudado pelo assistente') }))
    view.rerender(<GuideDetailView id="g1" canEdit onBack={vi.fn()} />)
    expect(await screen.findByText('Este guia mudou enquanto você editava')).toBeTruthy()
    expect((screen.getByLabelText(/^Texto/) as HTMLTextAreaElement).value).toBe(typed)
    fireEvent.click(screen.getByRole('button', { name: 'Carregar o que está salvo' }))
    await waitFor(() => expect((screen.getByLabelText(/^Texto/) as HTMLTextAreaElement).value).toBe('Mudado pelo assistente'))
  })

  it('regressão: Desfazer com edição não salva volta o formulário à vigente, sem aviso de conflito', async () => {
    mocks.detail.mockReturnValue(detail({ rascunho: content('Rascunho salvo') }))
    mocks.discard.mockImplementation(async () => {
      // O servidor apaga o rascunho e a consulta recarrega com a vigente.
      mocks.detail.mockReturnValue(detail({ rev: 6, rascunho: null }))
      return { rev: 6 }
    })
    const view = render(<GuideDetailView id="g1" canEdit onBack={vi.fn()} />)
    fireEvent.change(screen.getByLabelText(/^Texto/), { target: { value: 'Edição não salva' } })
    fireEvent.click(screen.getByRole('button', { name: /Desfazer/ }))
    await waitFor(() => expect(mocks.discard).toHaveBeenCalledWith(5))
    view.rerender(<GuideDetailView id="g1" canEdit onBack={vi.fn()} />)
    await waitFor(() => expect((screen.getByLabelText(/^Texto/) as HTMLTextAreaElement).value).toBe('Escolha o período'))
    expect(screen.queryByText('Este guia mudou enquanto você editava')).toBeNull()
  })

  it('sem edição pendente, o editor acompanha o conteúdo novo do servidor', async () => {
    const view = render(<GuideDetailView id="g1" canEdit onBack={vi.fn()} />)
    mocks.detail.mockReturnValue(detail({ rev: 7, rascunho: content('Novo do servidor') }))
    view.rerender(<GuideDetailView id="g1" canEdit onBack={vi.fn()} />)
    await waitFor(() => expect((screen.getByLabelText(/^Texto/) as HTMLTextAreaElement).value).toBe('Novo do servidor'))
  })

  it('histórico: Tornar ativa pede confirmação e reativa a versão (não cria outra)', async () => {
    render(<GuideDetailView id="g1" canEdit onBack={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Tornar a versão 1 ativa' }))
    const dialog = await screen.findByRole('alertdialog')
    expect(dialog.textContent).toContain('Nenhuma versão nova é criada')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Tornar ativa' }))
    await waitFor(() => expect(mocks.activate).toHaveBeenCalledWith({ versao: 1, rev: 5 }))
  })
})
