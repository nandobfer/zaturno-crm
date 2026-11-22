/** @vitest-environment happy-dom */

import React from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { BranchDto, RegionDto } from '@/features/companies/types'

const region: RegionDto = { id: 'r32', companyId: 'c1', codigo: '32', nome: 'PR + SC', ativa: true, filiaisCount: 2 }
const branch = (id: string): BranchDto => ({ id, companyId: 'c1', codigo: id, nome: `Filial ${id}`, cidade: '', uf: 'SC', regionalId: 'r32', regional: 'PR + SC', ativa: true })

vi.mock('framer-motion', async () => (await import('../../helpers/framer-motion')).framerMotionMock())
vi.mock('@/features/companies/hooks/useCompanies', () => ({
  adminCompanyTarget: (id: string) => ({ cacheId: id, apiBase: `/companies/${id}` }),
  useBranches: () => ({ data: [branch('CHA'), branch('LAG')], isLoading: false }),
  useRegions: () => ({ data: [region], isLoading: false }),
}))

import { UserCompanyLinks, type CompanyLinkValue } from '@/features/users/components/UserCompanyLinks'

const company = { id: 'c1', slug: 'orbita', nome: 'Órbita Pneus', ativa: true, corPrimaria: '#0B57C4', corSecundaria: null, logoUrl: null, filiaisCount: 2, usuariosCount: 0 }

afterEach(cleanup)

function renderLinks(link: CompanyLinkValue) {
  const onChange = vi.fn()
  render(<UserCompanyLinks companies={[company]} value={[link]} onChange={onChange} />)
  return { onChange, regional: screen.getByRole('checkbox', { name: /PR \+ SC/ }) as HTMLInputElement }
}

describe('vínculo em árvore (regional → filiais)', () => {
  it('filiais marcadas uma a uma deixam a regional em estado parcial, sem marcá-la', () => {
    const { regional } = renderLinks({ companyId: 'c1', filiais: ['CHA'], regionais: [] })
    expect(regional.checked).toBe(false)
    expect(regional.indeterminate).toBe(true)
    expect(screen.queryByText(/incluir também as futuras/)).toBeNull()
  })

  it('todas marcadas uma a uma: sugere marcar a regional; marcar limpa as filiais cobertas', () => {
    const { regional, onChange } = renderLinks({ companyId: 'c1', filiais: ['CHA', 'LAG'], regionais: [] })
    expect(screen.getByText(/incluir também as futuras/)).toBeTruthy()
    fireEvent.click(regional)
    expect(onChange).toHaveBeenCalledWith([{ companyId: 'c1', filiais: [], regionais: ['r32'] }])
  })

  it('regional marcada: filiais cobertas ficam marcadas e bloqueadas "pela regional"', () => {
    const { regional } = renderLinks({ companyId: 'c1', filiais: [], regionais: ['r32'] })
    expect(regional.checked).toBe(true)
    expect(regional.indeterminate).toBe(false)
    const cha = screen.getByRole('checkbox', { name: /Filial CHA/ }) as HTMLInputElement
    expect(cha.checked && cha.disabled).toBe(true)
    expect(screen.getAllByText('pela regional')).toHaveLength(2)
  })
})
