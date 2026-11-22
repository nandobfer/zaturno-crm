/** @vitest-environment happy-dom */

import React from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { framerMotionMock } from '../../helpers/framer-motion'

vi.mock('framer-motion', () => framerMotionMock())
vi.mock('@/features/companies/components/CompanyLogoField', () => ({ CompanyLogoField: () => <div /> }))
vi.mock('@/features/companies/components/theme/CompanyCoverField', () => ({ CompanyCoverField: () => <div /> }))
vi.mock('@/features/companies/components/CompanyThemePreview', () => ({ CompanyThemePreview: () => <section aria-label="Prévia da identidade visual" /> }))

import { CompanyForm } from '@/features/companies/components/CompanyForm'
import { CompanyThemeForm } from '@/features/companies/components/theme/CompanyThemeForm'
import type { CompanyDto } from '@/features/companies/types'

afterEach(cleanup)

const company = {
  id: 'c1', nome: 'Órbita Pneus', slug: 'orbita', ativa: true,
  corPrimaria: '#0B57C4', corSecundaria: '#0B57C4', descricao: '', icone: 'predio', menu: 'marca', logoUrl: null, capa: null,
} as unknown as CompanyDto

describe('cadastro da empresa no DS (#191)', () => {
  it('regressão #12: Dados gerais sem "Empresa de entrada" nem "Filial de entrada"; "Empresa ativa" na linha inteira', () => {
    render(<CompanyForm company={company} readOnly={false} saving={false} onSubmit={async () => true} />)
    expect(screen.getByLabelText('Nome')).toBeTruthy()
    expect(screen.getByLabelText('Identificador na URL')).toBeTruthy()
    expect(screen.queryByText('Empresa de entrada')).toBeNull()
    expect(screen.queryByText(/Filial de entrada/)).toBeNull()
    expect(screen.queryByRole('combobox')).toBeNull()
    const ativa = screen.getByText('Empresa ativa').closest('.sm\\:col-span-2')
    expect(ativa).not.toBeNull()
  })

  it('aba Tema: Desfazer e Salvar ficam fora da grade da prévia (a prévia não os cobre ao rolar)', () => {
    render(<CompanyThemeForm target={{ cacheId: "c1", apiBase: "/companies/c1" }} company={company} readOnly={false} saving={false} onSubmit={async () => true} />)
    const preview = screen.getByLabelText('Prévia da identidade visual')
    const grid = preview.closest('.grid')!
    expect(grid.contains(screen.getByRole('button', { name: 'Salvar' }))).toBe(false)
    expect(grid.contains(screen.getByRole('button', { name: 'Desfazer' }))).toBe(false)
  })
})
