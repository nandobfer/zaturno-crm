/** @vitest-environment jsdom */

import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { framerMotionMock } from '../../helpers/framer-motion'

vi.mock('framer-motion', () => framerMotionMock())
vi.mock('@/features/companies/hooks/useCompanyIdentityRealtime', () => ({ useCompanyIdentityRealtime: vi.fn() }))

import { CompanyHub } from '@/features/companies/components/hub/CompanyHub'
import type { MeCompany } from '@/features/users/types'

const today = new Date()
today.setHours(10, 5, 0, 0)

const base = { logoUrl: null, filiais: [], descricao: '', icone: 'predio' as const, capa: null, alcance: 'Todas as filiais' }
const companies: MeCompany[] = [
  {
    ...base,
    id: 'a',
    slug: 'agro',
    nome: 'CRM Agro',
    corPrimaria: '#16A34A',
    icone: 'trator',
    descricao: 'Máquinas e implementos',
    capa: { url: 'https://s3/capa.jpg', focoX: 20, focoY: 70 },
    alcance: '3 de 5 filiais',
    ultimoAcesso: today.toISOString(),
  },
  { ...base, id: 'c', slug: 'conc', nome: 'CRM Concessionárias', corPrimaria: '#0B57C4', ultimoAcesso: null },
]

beforeEach(() => window.history.replaceState(null, '', '/'))
afterEach(() => cleanup())

describe('hub de CRMs (#190)', () => {
  it('"Seus CRMs", vistos recentemente com a hora e um cartão de marca por CRM', () => {
    render(<CompanyHub companies={companies} cargo="Gerente" />)
    expect(screen.getByRole('heading', { level: 1, name: 'Seus CRMs' })).toBeTruthy()
    expect(screen.getByText('Cada empresa com a própria identidade. Escolha uma para começar.')).toBeTruthy()

    const recentes = screen.getByRole('region', { name: 'Vistos recentemente' })
    expect(within(recentes).getAllByRole('link').map((link) => link.getAttribute('href'))).toEqual(['/agro'])
    expect(within(recentes).getByText('hoje, 10:05')).toBeTruthy()

    const agro = screen.getByRole('link', { name: 'Entrar em CRM Agro' })
    expect(agro.getAttribute('href')).toBe('/agro')
    for (const text of ['Gerente', 'Máquinas e implementos', '3 de 5 filiais', 'Entrar']) expect(within(agro).getByText(text)).toBeTruthy()
    // "Entrar" com a seta, como no protótipo.
    expect(within(agro).getByText('Entrar').querySelector('svg')).not.toBeNull()
    expect((agro.querySelector('img') as HTMLImageElement).style.objectPosition).toBe('20% 70%')
    expect(within(agro).getByTestId('company-seal-icon').getAttribute('data-icon')).toBe('trator')

    const conc = screen.getByRole('link', { name: 'Entrar em CRM Concessionárias' })
    expect(conc.querySelector('img')).toBeNull()
  })

  it('busca sem acento, espaço nem hífen: título e anúncio do resultado, sem os recentes; vazio oferece limpar', () => {
    render(<CompanyHub companies={companies} cargo={null} />)
    fireEvent.change(screen.getByLabelText('Buscar CRM'), { target: { value: 'crm-concessionarias' } })
    expect(window.location.search).toBe('?busca=crm-concessionarias')
    expect(screen.getByRole('heading', { name: 'Resultado da busca' })).toBeTruthy()
    expect(screen.getByRole('status').textContent).toBe('1 CRM encontrado')
    expect(screen.queryByRole('region', { name: 'Vistos recentemente' })).toBeNull()
    expect(screen.queryByRole('link', { name: 'Entrar em CRM Agro' })).toBeNull()

    fireEvent.change(screen.getByLabelText('Buscar CRM'), { target: { value: 'xyz' } })
    expect(screen.getByText('Nenhum CRM encontrado')).toBeTruthy()
    expect(screen.getByText('Confira a grafia ou limpe a busca para ver todos os CRMs.')).toBeTruthy()
    // A ação do vazio (texto visível); o "x" da busca tem o mesmo nome acessível, mas só em aria-label.
    fireEvent.click(screen.getByText('Limpar busca'))
    expect(window.location.search).toBe('')
    expect(screen.getByRole('heading', { name: 'Todos os CRMs' })).toBeTruthy()
    expect(screen.getAllByRole('link', { name: /^Entrar em/ })).toHaveLength(2)
  })
})
