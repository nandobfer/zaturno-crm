/** @vitest-environment happy-dom */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { framerMotionMock } from '../../helpers/framer-motion'
import type { PaymentConditionDto, PriceImportHistoryDto, PriceImportPreviewDto, PriceImportSheetDto } from '@/features/products/types'

const mocks = vi.hoisted(() => ({ history: vi.fn(), cancel: vi.fn() }))

vi.mock('framer-motion', () => framerMotionMock())
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))
vi.mock('@/features/products/hooks/usePriceImport', () => ({
  usePriceImportHistory: () => mocks.history(),
  useCancelPriceImport: () => ({ mutate: mocks.cancel, isPending: false }),
}))

import { PriceImportPreview } from '@/features/products/components/price-import/PriceImportPreview'
import { PriceImportHistory } from '@/features/products/components/price-import/PriceImportHistory'

const CONDITIONS = [
  { id: 'c1', chave: 'a_vista', rotulo: 'À vista / 28dd', parcelas: 1, valorInformado: 'total', base: true, arquivado: false },
  { id: 'c6', chave: '6x', rotulo: '6X', parcelas: 6, valorInformado: 'parcela', base: false, arquivado: false },
] as PaymentConditionDto[]
const totais = (over: Partial<PriceImportSheetDto['totais']> = {}) => ({ nova: 0, atualizacao: 0, sem_alteracao: 0, erro: 0, avisos: 0, ...over })
const PREVIEW: PriceImportPreviewDto = {
  vigenteDesde: '2026-11-01',
  agendada: true,
  abas: [
    { nome: 'BASE DIN.', uf: null, motivo: 'Sem UF no nome da aba', condicoes: [], colunasIgnoradas: [], condicoesMantidas: [], linhas: [], totais: totais() },
    {
      nome: 'PR - TAB_OFC_ OUT_26',
      uf: 'PR',
      condicoes: ['a_vista', '6x'],
      colunasIgnoradas: ['PREÇO SELL IN', 'Preço mínimo'],
      condicoesMantidas: ['6xx'],
      linhas: [
        { linha: 5, sku: '132621', descricao: 'AGILIS 3', status: 'atualizacao', avisos: ['Oferta OF-0001 (Promo): o desconto é maior que o novo preço'], valores: { a_vista: 1595, '6x': 279 }, anteriores: { a_vista: 1500 } },
        { linha: 6, sku: '999999', descricao: 'Fora do catálogo', status: 'erro', motivo: 'Produto não cadastrado', avisos: [], valores: { a_vista: 100 }, anteriores: null },
      ],
      totais: totais({ atualizacao: 1, erro: 1, avisos: 1 }),
    },
    { nome: 'SC', uf: 'SC', condicoes: ['a_vista'], colunasIgnoradas: [], condicoesMantidas: [], linhas: [], totais: totais({ sem_alteracao: 3 }) },
  ],
}

beforeEach(() => vi.clearAllMocks())
afterEach(cleanup)

describe('prévia da tabela de preços', () => {
  it('mostra as UFs (só as com preço novo/alterado podem ser marcadas), as abas e colunas ignoradas e as linhas', () => {
    const toggle = vi.fn()
    render(<PriceImportPreview preview={PREVIEW} arquivoNome="Tab oficial.xlsx" conditions={CONDITIONS} ufs={['PR']} onToggleUf={toggle} />)
    expect(screen.getByText('Agendada')).toBeTruthy()
    expect(screen.getByText(/BASE DIN\./).parentElement!.textContent).toContain('Sem UF no nome da aba')
    expect(screen.getByText(/Colunas ignoradas \(nunca gravadas\): PREÇO SELL IN, Preço mínimo/)).toBeTruthy()
    expect(screen.getByText(/mantém o preço atual da UF\): 6xx/)).toBeTruthy()

    const pr = screen.getByLabelText('Importar PR') as HTMLButtonElement
    const sc = screen.getByLabelText('Importar SC') as HTMLButtonElement
    expect(pr.getAttribute('aria-checked')).toBe('true')
    expect(sc.disabled).toBe(true)
    fireEvent.click(pr)
    expect(toggle).toHaveBeenCalledWith('PR')

    const rows = document.querySelectorAll('tbody tr')
    expect(rows[0]!.getAttribute('data-status')).toBe('atualizacao')
    expect(rows[0]!.textContent).toMatch(/R\$\s1\.595,00/)
    expect(rows[0]!.textContent).toMatch(/R\$\s1\.500,00/)
    expect(rows[0]!.textContent).toContain('OF-0001')
    expect(rows[1]!.textContent).toContain('Produto não cadastrado')
  })
})

describe('histórico das importações', () => {
  const item = (over: Partial<PriceImportHistoryDto>): PriceImportHistoryDto => ({ id: 'i1', arquivoNome: 'Tab.xlsx', vigenteDesde: '2026-11-01', ufs: ['PR', 'SC'], usuario: 'Ana', criadoEm: '2026-10-15T13:00:00.000Z', totais: { novas: 2, atualizadas: 1, semAlteracao: 0, erros: 0 }, situacao: 'agendada', canceladaEm: null, ...over })

  it('só a agendada pode ser cancelada, com confirmação explícita', () => {
    mocks.history.mockReturnValue({ data: [item({}), item({ id: 'i2', situacao: 'aplicada', vigenteDesde: '2026-10-01' })], isLoading: false, isError: false })
    render(<PriceImportHistory active />)
    const buttons = screen.getAllByRole('button', { name: 'Cancelar importação' })
    expect(buttons).toHaveLength(1)
    fireEvent.click(buttons[0]!)
    expect(screen.getByText('Cancelar a importação de 01/11/2026?')).toBeTruthy()
    fireEvent.click(screen.getAllByRole('button', { name: 'Cancelar importação' }).at(-1)!)
    expect(mocks.cancel).toHaveBeenCalledWith('i1', expect.anything())
  })

  it('sem importações: estado vazio', () => {
    mocks.history.mockReturnValue({ data: [], isLoading: false, isError: false })
    render(<PriceImportHistory active />)
    expect(screen.getByText('Nenhuma importação ainda')).toBeTruthy()
  })
})
