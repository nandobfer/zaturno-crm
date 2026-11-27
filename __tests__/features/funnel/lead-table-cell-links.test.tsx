/** @vitest-environment happy-dom */

import React from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'

vi.mock('@/features/funnel/hooks/useFunnelBoard', () => ({ useFunnelBoard: () => ({ labelOf: (stage: string) => stage, colorOf: () => undefined }) }))

import { LeadTableCell } from '@/features/funnel/components/list/LeadTableCell'
import type { CustomFieldDto } from '@/features/custom-fields/types'
import type { LeadRowDto } from '@/features/funnel/types'

const FIELDS = [
  { chave: 'website', rotulo: 'Website', tipo: 'texto' },
  { chave: 'obs', rotulo: 'Observação', tipo: 'texto' },
] as CustomFieldDto[]

const row = (campos: LeadRowDto['campos']) => ({ id: 'l1', campos }) as LeadRowDto

function renderRow(campos: LeadRowDto['campos'], column: 'campo:website' | 'campo:obs' = 'campo:website') {
  const onOpen = vi.fn()
  render(
    <table>
      <tbody>
        <tr onClick={onOpen} onKeyDown={(event) => event.key === 'Enter' && onOpen()} tabIndex={0}>
          <td>
            <LeadTableCell row={row(campos)} column={column} fields={FIELDS} />
          </td>
        </tr>
      </tbody>
    </table>,
  )
  return onOpen
}

afterEach(cleanup)

describe('visão Lista do funil: campo Texto com site (ZC-68)', () => {
  it('mostra o link em nova guia; clicar ou dar Enter nele não abre a ficha do lead', () => {
    const onOpen = renderRow({ website: 'www.zaturno.com.br' })
    const link = screen.getByRole('link', { name: /www\.zaturno\.com\.br/ })
    expect(link.getAttribute('href')).toBe('https://www.zaturno.com.br')
    expect(link.getAttribute('target')).toBe('_blank')
    expect(link.closest('[title]')!.getAttribute('title')).toBe('www.zaturno.com.br')
    fireEvent.keyDown(link, { key: 'Enter' })
    fireEvent.click(link)
    expect(onOpen).not.toHaveBeenCalled()
    fireEvent.click(link.closest('td')!)
    expect(onOpen).toHaveBeenCalledTimes(1)
  })

  it('frase continua texto e vazio continua "—"', () => {
    renderRow({ obs: 'Ligar depois das 14h' }, 'campo:obs')
    expect(screen.getByText('Ligar depois das 14h')).toBeTruthy()
    expect(screen.queryByRole('link')).toBeNull()
    cleanup()
    renderRow({})
    expect(screen.getByText('—')).toBeTruthy()
    expect(screen.queryByRole('link')).toBeNull()
  })
})
