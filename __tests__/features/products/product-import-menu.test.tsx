/** @vitest-environment happy-dom */

import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'

const mocks = vi.hoisted(() => ({ permissions: [] as string[], open: vi.fn(), template: vi.fn() }))

vi.mock('@/features/users/hooks/usePermissions', () => ({ usePermissions: () => ({ can: (key: string) => mocks.permissions.includes(key) }) }))
vi.mock('@/features/products/hooks/useProductImport', () => ({
  useProductImport: () => ({ open: mocks.open, handleDownloadTemplate: mocks.template, getInputProps: () => ({ type: 'file' }), isImporting: false, previewOpen: false, setPreviewOpen: vi.fn(), importData: [], handleConfirmImport: vi.fn() }),
}))
vi.mock('@/features/spreadsheet-import/components/SpreadsheetImportPreviewDialog', () => ({ SpreadsheetImportPreviewDialog: () => null }))
vi.mock('@/features/products/components/price-import/PriceImportDialog', () => ({ PriceImportDialog: ({ open }: { open: boolean }) => (open ? <div>diálogo da tabela de preços</div> : null) }))
// Menu simplificado: o conteúdo fica sempre visível e cada item é um botão que dispara `onSelect`.
vi.mock('@/components/zaturno/action-menu', () => ({
  ActionMenu: ({ trigger, items }: { trigger: ReactNode; items: Array<{ type?: string; label?: string; onSelect?: () => void }> }) => (
    <div>
      {trigger}
      <div role="menu">
        {items.map((item, index) =>
          item.type ? (
            <hr key={index} />
          ) : (
            <button key={index} type="button" role="menuitem" onClick={() => item.onSelect?.()}>
              {item.label}
            </button>
          ),
        )}
      </div>
    </div>
  ),
}))

import { ProductImportMenu } from '@/features/products/components/list/ProductImportMenu'

beforeEach(() => vi.clearAllMocks())
afterEach(cleanup)

describe('menu "Importar" da lista de produtos', () => {
  it('com as duas permissões: cadastro abre o arquivo, tabela de preços abre o diálogo, e o modelo baixa', () => {
    mocks.permissions = ['products.import', 'products.prices.import']
    render(<ProductImportMenu />)
    expect(screen.getAllByRole('button', { name: /Importar/ })).toHaveLength(1)
    fireEvent.click(screen.getByRole('menuitem', { name: /Cadastro de produtos/ }))
    expect(mocks.open).toHaveBeenCalled()
    fireEvent.click(screen.getByRole('menuitem', { name: /Tabela de preços por UF/ }))
    expect(screen.getByText('diálogo da tabela de preços')).toBeTruthy()
    fireEvent.click(screen.getByRole('menuitem', { name: /Baixar modelo de cadastro/ }))
    expect(mocks.template).toHaveBeenCalled()
  })

  it('só a tabela de preços: sem cadastro nem modelo', () => {
    mocks.permissions = ['products.prices.import']
    render(<ProductImportMenu />)
    expect(screen.getAllByRole('menuitem').map((item) => item.textContent)).toEqual([expect.stringContaining('Tabela de preços por UF')])
  })

  it('sem nenhuma permissão de importar, o botão não aparece', () => {
    mocks.permissions = ['products.view']
    const { container } = render(<ProductImportMenu />)
    expect(container.innerHTML).toBe('')
  })
})
