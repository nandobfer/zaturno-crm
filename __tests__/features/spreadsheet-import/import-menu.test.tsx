/** @vitest-environment happy-dom */

import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'

const { mocks, workflow } = vi.hoisted(() => {
  const mocks = { open: vi.fn(), template: vi.fn(), isImporting: false }
  const workflow = () => ({
    open: mocks.open,
    handleDownloadTemplate: mocks.template,
    getInputProps: () => ({ type: 'file' }),
    isImporting: mocks.isImporting,
    previewOpen: false,
    setPreviewOpen: vi.fn(),
    importData: [],
    handleConfirmImport: vi.fn(),
  })
  return { mocks, workflow }
})

// O menu de importação renderiza o hook do quadro do funil (ZC-29), que usa `QueryClient` sem provider.
vi.mock('@tanstack/react-query', async (importOriginal) => ({ ...(await importOriginal<object>()), useQueryClient: () => ({ invalidateQueries: vi.fn() }) }))
vi.mock('@/features/companies/hooks/useCompanySlug', () => ({ useCompanySlug: () => 'acme' }))
vi.mock('@/features/spreadsheet-import/hooks/useSpreadsheetImportWorkflow', () => ({ useSpreadsheetImportWorkflow: workflow }))
vi.mock('@/features/offers/hooks/useOfferImport', () => ({ useOfferImport: workflow }))
vi.mock('@/features/spreadsheet-import/components/SpreadsheetImportPreviewDialog', () => ({ SpreadsheetImportPreviewDialog: () => null }))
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

import { ClientImportControls } from '@/features/clients/components/ClientImportControls'
import { OfferImportControls } from '@/features/offers/components/OfferImportControls'
import { LeadImportControls } from '@/features/funnel/components/LeadImportControls'
import { ImportMenu } from '@/features/spreadsheet-import/components/ImportMenu'

beforeEach(() => {
  vi.clearAllMocks()
  mocks.isImporting = false
})
afterEach(cleanup)

describe('menu "Importar" nas telas de clientes, ofertas e funil (mesmo de produtos)', () => {
  it.each([
    ['clientes', ClientImportControls, /Clientes e contatos/, /Baixar modelo de clientes/],
    ['ofertas', OfferImportControls, /Ofertas/, /Baixar modelo de ofertas/],
    ['funil', LeadImportControls, /Leads/, /Baixar modelo de leads/],
  ])('%s: um botão Importar; a opção abre o arquivo e o modelo baixa', (_tela, Controls, option, template) => {
    render(<Controls />)
    expect(screen.getAllByRole('button', { name: /Importar/ })).toHaveLength(1)
    fireEvent.click(screen.getByRole('menuitem', { name: option }))
    expect(mocks.open).toHaveBeenCalled()
    fireEvent.click(screen.getByRole('menuitem', { name: template }))
    expect(mocks.template).toHaveBeenCalled()
  })

  it('importando: o botão fica desabilitado; sem opções, o menu não aparece', () => {
    mocks.isImporting = true
    render(<OfferImportControls />)
    expect(screen.getByRole('button', { name: /Importar/ }).hasAttribute('disabled')).toBe(true)
    cleanup()
    const { container } = render(<ImportMenu options={[]} />)
    expect(container.innerHTML).toBe('')
  })
})
