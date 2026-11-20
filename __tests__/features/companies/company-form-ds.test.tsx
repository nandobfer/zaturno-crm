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
import type { BranchDto, CompanyDto } from '@/features/companies/types'

afterEach(cleanup)

const company = {
  id: 'c1', nome: 'Órbita Pneus', slug: 'orbita', ativa: true, entrada: true, filialEntradaId: null,
  corPrimaria: '#0B57C4', corSecundaria: '#0B57C4', descricao: '', icone: 'predio', menu: 'marca', logoUrl: null, capa: null,
} as unknown as CompanyDto
const branches = [{ id: 'b1', codigo: '01', nome: 'Matriz' }] as unknown as BranchDto[]

describe('cadastro da empresa no DS (#191)', () => {
  it('Filial de entrada usa a seleção do DS (lista no padrão, não a do sistema) e mostra "Sem filial" sem valor', () => {
    render(<CompanyForm company={company} branches={branches} readOnly={false} saving={false} onSubmit={async () => true} />)
    const trigger = screen.getByRole('combobox', { name: 'Filial de entrada (contatos não identificados)' })
    expect(trigger.tagName).toBe('BUTTON')
    expect(trigger.textContent).toContain('Sem filial')
  })

  it('aba Tema: Desfazer e Salvar ficam fora da grade da prévia (a prévia não os cobre ao rolar)', () => {
    render(<CompanyThemeForm company={company} readOnly={false} saving={false} onSubmit={async () => true} />)
    const preview = screen.getByLabelText('Prévia da identidade visual')
    const grid = preview.closest('.grid')!
    expect(grid.contains(screen.getByRole('button', { name: 'Salvar' }))).toBe(false)
    expect(grid.contains(screen.getByRole('button', { name: 'Desfazer' }))).toBe(false)
  })
})
