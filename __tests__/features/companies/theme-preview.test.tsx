/** @vitest-environment happy-dom */

import React from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { framerMotionMock } from '../../helpers/framer-motion'

vi.mock('framer-motion', () => framerMotionMock())
vi.mock('@/features/companies/components/CompanyLogoField', () => ({ CompanyLogoField: () => null }))
vi.mock('@/features/companies/components/theme/CompanyCoverField', () => ({ CompanyCoverField: () => null }))
vi.mock('@/features/users/hooks/useCurrentUser', () => ({
  useCurrentUser: () => ({ data: { cargos: [{ nome: 'Vendedor', posicao: 3, ativo: true }, { nome: 'Gerente', posicao: 1, ativo: true }] } }),
}))

import { CompanyThemeForm } from '@/features/companies/components/theme/CompanyThemeForm'
import type { CompanyDto } from '@/features/companies/types'

afterEach(cleanup)

const company: CompanyDto = {
  id: 'c1', slug: 'acme', nome: 'Acme', ativa: true, corPrimaria: '#0B57C4', corSecundaria: null,
  logoUrl: null, descricao: '', icone: 'predio', menu: 'marca', capa: null, filiaisCount: 0, usuariosCount: 0,
}

const preview = () => screen.getByRole('region', { name: 'Prévia da identidade visual' })
const card = () => preview().querySelector('[data-brand]') as HTMLElement

describe('aba Tema da empresa (#189)', () => {
  it('trocar a cor atualiza a marca da prévia na hora; cor ajustada avisa a cor final', () => {
    render(<CompanyThemeForm target={{ cacheId: "c1", apiBase: "/companies/c1" }} company={company} readOnly={false} saving={false} onSubmit={vi.fn()} />)
    expect(card().style.getPropertyValue('--sp-brand-bold-light')).toBe('#0B57C4')
    fireEvent.input(screen.getByLabelText('Escolher a cor da marca'), { target: { value: '#fce500' } })
    expect(card().style.getPropertyValue('--sp-brand-bold-light')).not.toBe('#0B57C4')
    expect(screen.getByText(/^Ajustada para #[0-9A-F]{6} no tema claro$/)).toBeTruthy()
  })

  it('cartão da prévia com o cargo mais alto de quem edita, a descrição e o ícone escolhido', () => {
    render(<CompanyThemeForm target={{ cacheId: "c1", apiBase: "/companies/c1" }} company={company} readOnly={false} saving={false} onSubmit={vi.fn()} />)
    expect(within(preview()).getByText('Gerente')).toBeTruthy()
    fireEvent.change(screen.getByLabelText('Descrição'), { target: { value: 'Pneus e serviços' } })
    expect(within(preview()).getByText('Pneus e serviços')).toBeTruthy()
    expect(screen.getByText('16/80')).toBeTruthy()
    // ZC-22: o catálogo é o lucide inteiro (grade virtualizada); a busca acha o ícone e grava o nome do lucide.
    fireEvent.change(screen.getByLabelText('Buscar ícone'), { target: { value: 'caminhão' } })
    fireEvent.click(screen.getByRole('radio', { name: 'Caminhão' }))
    expect(within(card()).getByTestId('company-seal-icon').getAttribute('data-icon')).toBe('truck')
  })

  it('ZC-79: só Claro e Escuro; o fundo do menu muda a moldura do Claro (o antigo Padrão) e o Escuro não muda', () => {
    render(<CompanyThemeForm target={{ cacheId: "c1", apiBase: "/companies/c1" }} company={company} readOnly={false} saving={false} onSubmit={vi.fn()} />)
    expect(screen.queryByTestId('frame-sidebar-default')).toBeNull()
    // Marca: tom escuro da cor da empresa, sem esquema neutro (o Claro neutro de antes deixou de existir).
    expect(screen.getByTestId('frame-sidebar-light').style.colorScheme).toBe('')
    fireEvent.click(screen.getByRole('radio', { name: 'Escuro' }))
    expect(screen.getByTestId('frame-sidebar-light').style.colorScheme).toBe('dark')
    expect(screen.getByTestId('frame-sidebar-dark').style.colorScheme).toBe('dark')
    fireEvent.click(screen.getByRole('radio', { name: 'Claro' }))
    expect(screen.getByTestId('frame-sidebar-light').style.colorScheme).toBe('light')
    expect(screen.getByTestId('frame-sidebar-dark').style.colorScheme).toBe('dark')
  })

  it('com logo, o ícone continua escolhível (vale onde não há logo); salvar envia só o tema', async () => {
    const onSubmit = vi.fn()
    render(<CompanyThemeForm target={{ cacheId: "c1", apiBase: "/companies/c1" }} company={{ ...company, logoUrl: 'https://s3/logo.png' }} readOnly={false} saving={false} onSubmit={onSubmit} />)
    expect(screen.getByRole('radiogroup', { name: 'Ícone' })).toBeTruthy()
    expect(screen.getByText('Aparece quando a empresa não tem logo: no menu lateral, no seletor de CRM, no selo da barra e no cartão do hub.')).toBeTruthy()
    fireEvent.change(screen.getByLabelText('Descrição'), { target: { value: 'Concessionária' } })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    await waitFor(() => expect(onSubmit).toHaveBeenCalled())
    expect(onSubmit.mock.calls[0]![0]).toEqual({ corPrimaria: '#0B57C4', corSecundaria: null, descricao: 'Concessionária', icone: 'predio', menu: 'marca' })
  })

  it('depois de salvar (regressão), "Salvar" e "Desfazer" voltam a desabilitar; falhou, continuam', async () => {
    const onSubmit = vi.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true)
    render(<CompanyThemeForm target={{ cacheId: "c1", apiBase: "/companies/c1" }} company={company} readOnly={false} saving={false} onSubmit={onSubmit} />)
    fireEvent.change(screen.getByLabelText('Descrição'), { target: { value: 'Pneus' } })
    const salvar = screen.getByRole('button', { name: 'Salvar' }) as HTMLButtonElement
    fireEvent.click(salvar)
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1))
    expect(salvar.disabled).toBe(false)
    fireEvent.click(salvar)
    await waitFor(() => expect(salvar.disabled).toBe(true))
    expect((screen.getByRole('button', { name: 'Desfazer' }) as HTMLButtonElement).disabled).toBe(true)
  })
})
