/** @vitest-environment happy-dom */

import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { framerMotionMock } from '../../helpers/framer-motion'

vi.mock('framer-motion', () => framerMotionMock())
vi.mock('next/navigation', () => ({ useRouter: () => ({ replace: vi.fn() }), useSearchParams: () => new URLSearchParams(), usePathname: () => '/' }))

import { TemplateList } from '@/features/settings/components/whatsapp/templates/TemplateList'
import { DEFAULT_TEMPLATE_FILTERS } from '@/features/settings/components/whatsapp/templates/TemplateFilters'
import type { WhatsAppTemplateDto, WhatsAppTemplateListDto } from '@/features/settings/types'

const template = (templateId: string, name: string): WhatsAppTemplateDto => ({
  templateId, wabaId: 'w', isGlobalWaba: false, name, language: 'pt_BR', category: 'MARKETING', status: 'APPROVED', rejectedReason: null, qualityScore: null,
  header: null, body: { text: `Texto de ${name}` }, footer: null, buttons: [], updatedAt: '2026-09-01', ownedByCompany: true, canEdit: true, canDelete: true, lockReason: null,
})
const data: WhatsAppTemplateListDto = { registrationId: 'r', isGlobalWaba: false, templates: [template('a', 'oferta'), template('b', 'aviso')], lastSyncedAt: null, syncError: null }

function renderSelect(selectedId: string | null, onSelect = vi.fn(), disabled = false, onlySelected = false, showSync = true) {
  render(
    <TemplateList
      data={data} isLoading={false} isError={false} error={null} onRetry={vi.fn()} onSync={vi.fn()} syncing={false}
      filters={DEFAULT_TEMPLATE_FILTERS} onFiltersChange={vi.fn()} onClearFilters={vi.fn()} showStatusFilter={false}
      empty={{ description: 'Vazio' }} mode={{ kind: 'select', selectedId, onSelect, disabled }} onlySelected={onlySelected} showSync={showSync}
    />,
  )
  return onSelect
}

afterEach(() => cleanup())

describe('TemplateList em modo seleção', () => {
  it('a linha inteira seleciona (botão alternado), sem editar/visualizar/excluir', () => {
    const onSelect = renderSelect('a')
    expect(screen.getByRole('button', { name: 'oferta' }).getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByRole('button', { name: 'aviso' }).getAttribute('aria-pressed')).toBe('false')
    expect(screen.queryByRole('button', { name: /Editar|Visualizar|Excluir/ })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'aviso' }))
    expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ templateId: 'b' }))
  })

  it('onlySelected: com escolha mostra só o escolhido, sem filtros; clicar nele de novo chama onSelect (desfazer)', () => {
    const onSelect = renderSelect('a', vi.fn(), false, true)
    expect(screen.queryByRole('button', { name: 'aviso' })).toBeNull()
    expect(screen.queryByRole('textbox', { name: /Buscar/ })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'oferta' }))
    expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ templateId: 'a' }))
    cleanup()
    renderSelect('sumiu', vi.fn(), false, true)
    expect(screen.getByRole('button', { name: 'aviso' })).toBeTruthy()
  })

  it('showSync={false}: sem "Sincronizado…", sem Sincronizar e sem aviso de falha da Meta', () => {
    render(
      <TemplateList
        data={{ ...data, lastSyncedAt: '2026-09-30T10:00:00Z', syncError: 'timeout' }} isLoading={false} isError={false} error={null} onRetry={vi.fn()}
        filters={DEFAULT_TEMPLATE_FILTERS} onFiltersChange={vi.fn()} onClearFilters={vi.fn()} showSync={false}
        empty={{ description: 'Vazio' }} mode={{ kind: 'select', selectedId: null, onSelect: vi.fn() }}
      />,
    )
    expect(screen.queryByRole('button', { name: /Sincronizar/ })).toBeNull()
    expect(screen.queryByText(/Sincronizado com a Meta/)).toBeNull()
    expect(screen.queryByText(/A Meta não respondeu/)).toBeNull()
    cleanup()
    renderSelect(null)
    expect(screen.getByRole('button', { name: /Sincronizar/ })).toBeTruthy()
  })

  it('desabilitado (campanha em leitura) não seleciona', () => {
    const onSelect = renderSelect(null, vi.fn(), true)
    const row = screen.getByRole('button', { name: 'oferta' }) as HTMLButtonElement
    expect(row.disabled).toBe(true)
    fireEvent.click(row)
    expect(onSelect).not.toHaveBeenCalled()
  })
})
