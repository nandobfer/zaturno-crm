/** @vitest-environment jsdom */

import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { framerMotionMock } from '../../helpers/framer-motion'

const mocks = vi.hoisted(() => ({
  navigate: vi.fn(),
  granted: [] as string[],
  me: undefined as unknown,
  registry: { data: undefined as unknown, isLoading: false, isError: false, refetch: vi.fn() },
  useCompanies: vi.fn(),
}))

vi.mock('framer-motion', () => framerMotionMock())
vi.mock('@/features/companies/hooks/useCompanyIdentityRealtime', () => ({ useCompanyIdentityRealtime: vi.fn() }))
// Link observável: o clique registra o destino (como a navegação do Next faria).
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode } & Record<string, unknown>) => (
    <a
      href={href}
      {...rest}
      onClick={(event) => {
        event.preventDefault()
        mocks.navigate(href)
      }}
    >
      {children}
    </a>
  ),
}))
vi.mock('@/features/users/hooks/usePermissions', () => ({
  usePermissions: () => ({ can: (key: string) => mocks.granted.includes(key) }),
}))
vi.mock('@/features/users/hooks/useCurrentUser', () => ({
  useCurrentUser: () => ({ data: mocks.me, isLoading: false }),
}))
vi.mock('@/features/companies/hooks/useCompanies', () => ({
  useCompanies: (options?: { enabled?: boolean }) => {
    mocks.useCompanies(options)
    return options?.enabled === false ? { data: undefined, isLoading: false, isError: false, refetch: vi.fn() } : mocks.registry
  },
}))

import { CompanyHub } from '@/features/companies/components/hub/CompanyHub'
import type { CompanyListItemDto } from '@/features/companies/types'
import type { MeCompany } from '@/features/users/types'

const today = new Date()
today.setHours(10, 5, 0, 0)

const base = { logoUrl: null, filiais: [], descricao: '', icone: 'predio' as const, capa: null, alcance: 'Todas as filiais', plano: null }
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

const dto = (id: string, slug: string, nome: string, extra: Partial<CompanyListItemDto> = {}): CompanyListItemDto => ({
  id, slug, nome, ativa: true, corPrimaria: '#0B57C4', corSecundaria: null, logoUrl: null, descricao: '', icone: 'predio', menu: 'marca',
  capa: null, filiaisCount: 3, usuariosCount: 1, plano: null, ...extra,
})
const registry = [
  dto('a', 'agro', 'CRM Agro', { filiaisCount: 5, usuariosCount: 12, plano: { id: 'sol', nome: 'Sol', descontinuadoAte: null } }),
  dto('c', 'conc', 'CRM Concessionárias', { filiaisCount: 1, plano: { id: 'lua', nome: 'Lua', descontinuadoAte: null } }),
  dto('i', 'velha', 'CRM Antigo', { ativa: false, filiaisCount: 0, usuariosCount: 0, plano: { id: 'terra', nome: 'Terra', descontinuadoAte: '2026-12-01T15:00:00.000Z' } }),
]

beforeEach(() => {
  window.history.replaceState(null, '', '/')
  vi.clearAllMocks()
  mocks.granted = []
  mocks.me = undefined
  mocks.registry = { data: undefined, isLoading: false, isError: false, refetch: vi.fn() }
})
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
    // "Entrar" com a seta.
    expect(within(agro).getByText('Entrar').querySelector('svg')).not.toBeNull()
    expect((agro.querySelector('img') as HTMLImageElement).style.objectPosition).toBe('20% 70%')
    expect(within(agro).getByTestId('company-seal-icon').getAttribute('data-icon')).toBe('trator')

    const conc = screen.getByRole('link', { name: 'Entrar em CRM Concessionárias' })
    expect(conc.querySelector('img')).toBeNull()
  })

  it('selo do plano (ZC-12) só no cartão que o traz (permissão decidida no servidor)', () => {
    const withPlan = companies.map((company) => (company.id === 'a' ? { ...company, plano: { id: 'lua', nome: 'Lua', descontinuadoAte: null } } : company))
    render(<CompanyHub companies={withPlan} cargo="Gerente" />)
    const agro = screen.getByRole('link', { name: 'Entrar em CRM Agro' })
    expect(within(agro).getByTestId('company-plan-badge').querySelector('[aria-hidden]')!.textContent).toBe('Plano Lua')
    // O link inteiro tem rótulo próprio: o plano chega ao leitor de tela pela descrição.
    expect(document.getElementById(agro.getAttribute('aria-describedby')!)?.textContent).toBe('Plano Lua')
    const conc = screen.getByRole('link', { name: 'Entrar em CRM Concessionárias' })
    expect(within(conc).queryByTestId('company-plan-badge')).toBeNull()
    expect(conc.hasAttribute('aria-describedby')).toBe(false)
    expect(within(screen.getByRole('region', { name: 'Vistos recentemente' })).queryByTestId('company-plan-badge')).toBeNull()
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

describe('hub único com o recorte administrativo (#12)', () => {
  it('quem não é administrador vê exatamente o hub de hoje: sem cadastro buscado, sem dados nem botões administrativos', () => {
    mocks.registry.data = registry
    render(<CompanyHub companies={companies} cargo="Vendedor" />)
    expect(mocks.useCompanies).toHaveBeenCalledWith({ enabled: false })
    expect(screen.queryByTestId('company-card-admin')).toBeNull()
    expect(screen.queryByText('Nova empresa')).toBeNull()
    expect(screen.queryByRole('link', { name: /^Editar/ })).toBeNull()
    expect(screen.queryByText('/agro')).toBeNull()
    expect(screen.getByRole('link', { name: 'Entrar em CRM Agro' }).tagName).toBe('A')
  })

  it('no início, com companies.view: identificador, filiais, usuários e status no cartão; sem Editar nem Nova empresa', () => {
    mocks.granted = ['companies.view']
    mocks.registry.data = registry
    render(<CompanyHub companies={companies} cargo="Administrador" />)
    expect(mocks.useCompanies).toHaveBeenCalledWith({ enabled: true })
    const agro = screen.getByRole('article', { name: 'CRM Agro' })
    const admin = within(agro).getByTestId('company-card-admin')
    for (const text of ['/agro', '5 filiais', '12 usuários', 'Ativa']) expect(within(admin).getByText(text)).toBeTruthy()
    expect(within(screen.getByRole('article', { name: 'CRM Concessionárias' })).getByText('1 filial')).toBeTruthy()
    expect(screen.queryByRole('link', { name: /^Editar/ })).toBeNull()
    expect(screen.queryByText('Nova empresa')).toBeNull()
    // Inativa não aparece no início: lá ficam só os CRMs acessíveis.
    expect(screen.queryByText('CRM Antigo')).toBeNull()
  })

  it('no início, com companies.edit: "Editar" leva ao cadastro e "Entrar" ao CRM, cada um no próprio destino', () => {
    mocks.granted = ['companies.view', 'companies.edit']
    mocks.registry.data = registry
    render(<CompanyHub companies={companies} cargo="Administrador" />)
    const agro = screen.getByRole('article', { name: 'CRM Agro' })

    const edit = within(agro).getByRole('link', { name: 'Editar CRM Agro' })
    // "Editar" fica fora do link de entrada (sem link dentro de link) e por cima dele.
    const enter = within(agro).getByRole('link', { name: 'Entrar em CRM Agro' })
    expect(enter.contains(edit)).toBe(false)
    expect(edit.className).toContain('z-10')
    expect(enter.className).toContain('after:inset-0')
    expect(agro.className).toContain('relative')

    fireEvent.click(within(edit).getByText('Editar'))
    expect(mocks.navigate).toHaveBeenLastCalledWith('/administracao/empresas/a')
    fireEvent.click(edit.querySelector('svg')!)
    expect(mocks.navigate).toHaveBeenLastCalledWith('/administracao/empresas/a')

    fireEvent.click(within(enter).getByText('Entrar'))
    expect(mocks.navigate).toHaveBeenLastCalledWith('/agro')
    expect(mocks.navigate).toHaveBeenCalledTimes(3)

    fireEvent.click(screen.getByText('Nova empresa'))
    expect(mocks.navigate).toHaveBeenLastCalledWith('/administracao/empresas/nova')
  })

  it('administrador sem nenhum CRM e sem empresas cadastradas: vazio com "Criar a primeira empresa"', () => {
    mocks.granted = ['companies.view', 'companies.edit']
    mocks.registry.data = []
    render(<CompanyHub companies={[]} cargo="Administrador" />)
    expect(screen.getByRole('heading', { name: 'Nenhuma empresa cadastrada' })).toBeTruthy()
    fireEvent.click(screen.getByText('Criar a primeira empresa'))
    expect(mocks.navigate).toHaveBeenCalledWith('/administracao/empresas/nova')
    expect(screen.queryByText('Nenhum CRM encontrado')).toBeNull()
  })

  it('administrador sem CRM acessível, mas com empresas cadastradas: "Ver empresas" em vez de criar a primeira', () => {
    mocks.granted = ['companies.view', 'companies.edit']
    mocks.registry.data = [registry[2]]
    render(<CompanyHub companies={[]} cargo="Administrador" />)
    expect(screen.getByRole('heading', { name: 'Nenhum CRM ativo liberado para você' })).toBeTruthy()
    expect(screen.queryByText('Criar a primeira empresa')).toBeNull()
    fireEvent.click(screen.getByText('Ver empresas'))
    expect(mocks.navigate).toHaveBeenCalledWith('/administracao/empresas')
  })

  it('regressão: administrador sem companies.view e sem CRM não lê "Nenhuma empresa cadastrada" (o total é desconhecido)', () => {
    mocks.granted = ['users.view']
    render(<CompanyHub companies={[]} cargo={null} />)
    expect(screen.getByRole('heading', { name: 'Nenhum CRM liberado' })).toBeTruthy()
    expect(screen.getByText('Você ainda não tem acesso a nenhum CRM. Fale com o administrador do grupo.')).toBeTruthy()
    expect(screen.queryByText('Nenhuma empresa cadastrada')).toBeNull()
    expect(screen.queryByText('Criar a primeira empresa')).toBeNull()
    expect(screen.queryByText('Ver empresas')).toBeNull()
  })

  it('com companies.view sem companies.edit e cadastro vazio: "Nenhuma empresa cadastrada" sem oferecer criar', () => {
    mocks.granted = ['companies.view']
    mocks.registry.data = []
    render(<CompanyHub companies={[]} cargo={null} />)
    expect(screen.getByRole('heading', { name: 'Nenhuma empresa cadastrada' })).toBeTruthy()
    expect(screen.queryByText('Criar a primeira empresa')).toBeNull()
  })
})

describe('cadastro de empresas = hub (/administracao/empresas, #12)', () => {
  beforeEach(() => {
    mocks.granted = ['companies.view', 'companies.edit']
    mocks.me = { cargos: [{ nome: 'Administrador', posicao: 0, ativo: true }], empresas: companies }
    mocks.registry.data = registry
  })

  it('todas as empresas, inclusive a inativa, com o cargo de quem vê e "Entrar" desabilitado onde não há CRM', () => {
    render(<CompanyHub mode="admin" />)
    expect(screen.getByRole('heading', { level: 1, name: 'Empresas' })).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'Todas as empresas' })).toBeTruthy()
    expect(screen.getAllByRole('article')).toHaveLength(3)

    const agro = screen.getByRole('article', { name: 'CRM Agro' })
    expect(within(agro).getByText('Administrador')).toBeTruthy()
    expect(within(agro).getByText('3 de 5 filiais')).toBeTruthy()

    const old = screen.getByRole('article', { name: 'CRM Antigo' })
    expect(within(old).queryByRole('link', { name: /^Entrar/ })).toBeNull()
    const disabled = within(old).getByText('Entrar').closest('[aria-disabled="true"]')!
    expect(disabled).not.toBeNull()
    expect(document.getElementById(disabled.getAttribute('aria-describedby')!)?.textContent).toBe('Empresa inativa')
    expect(within(old).getByText('Inativa')).toBeTruthy()
    expect(within(old).queryByText('Administrador')).toBeNull()
    fireEvent.click(within(old).getByText('Entrar'))
    expect(mocks.navigate).not.toHaveBeenCalled()
    // Editar continua disponível para a inativa.
    fireEvent.click(within(old).getByRole('link', { name: 'Editar CRM Antigo' }))
    expect(mocks.navigate).toHaveBeenCalledWith('/administracao/empresas/i')
  })

  it('com companies.view sem companies.edit: dados administrativos sem Editar nem Nova empresa', () => {
    mocks.granted = ['companies.view']
    render(<CompanyHub mode="admin" />)
    expect(screen.getAllByTestId('company-card-admin')).toHaveLength(3)
    expect(screen.queryByRole('link', { name: /^Editar/ })).toBeNull()
    expect(screen.queryByText('Nova empresa')).toBeNull()
  })

  it('busca por identificador e filtro de status, com o estado na URL', async () => {
    render(<CompanyHub mode="admin" />)
    fireEvent.change(screen.getByLabelText('Nome ou identificador'), { target: { value: 'velha' } })
    await waitFor(() => expect(window.location.search).toBe('?busca=velha'))
    expect(screen.getAllByRole('article').map((card) => card.getAttribute('aria-label'))).toEqual(['CRM Antigo'])
    expect(screen.getByRole('status').textContent).toBe('1 empresa encontrada')
  })

  it('status na URL filtra as inativas; sem resultado, "Limpar filtros"', () => {
    window.history.replaceState(null, '', '/administracao/empresas?status=inativa')
    render(<CompanyHub mode="admin" />)
    expect(screen.getAllByRole('article').map((card) => card.getAttribute('aria-label'))).toEqual(['CRM Antigo'])
    cleanup()
    window.history.replaceState(null, '', '/administracao/empresas?busca=zzz')
    render(<CompanyHub mode="admin" />)
    expect(screen.getByText('Nenhuma empresa encontrada')).toBeTruthy()
    fireEvent.click(screen.getAllByText('Limpar filtros').at(-1)!)
    expect(window.location.search).toBe('')
    expect(screen.getAllByRole('article')).toHaveLength(3)
  })

  it('selo do plano (ZC-12) no canto superior esquerdo da capa; descontinuado em amarelo com a data', () => {
    render(<CompanyHub mode="admin" />)
    const agro = within(screen.getByRole('article', { name: 'CRM Agro' })).getByTestId('company-plan-badge')
    expect(agro.querySelector('[aria-hidden]')!.textContent).toBe('Plano Sol')
    expect(agro.classList.contains('left-3')).toBe(true)
    expect(agro.classList.contains('top-3')).toBe(true)
    expect(agro.querySelector('.bg-information')).not.toBeNull()
    // "Entrar" (rótulo próprio) leva o plano como descrição acessível.
    const enter = within(screen.getByRole('article', { name: 'CRM Agro' })).getByRole('link', { name: 'Entrar em CRM Agro' })
    expect(document.getElementById(enter.getAttribute('aria-describedby')!)?.textContent).toBe('Plano Sol')
    const old = within(screen.getByRole('article', { name: 'CRM Antigo' })).getByTestId('company-plan-badge')
    expect(old.querySelector('.bg-warning')).not.toBeNull()
    // O aviso de vigência é texto para o leitor de tela (não um aria-label num span genérico) e a dica.
    expect(old.querySelector('.sr-only')!.textContent).toBe('Plano Terra — descontinuado, vale até 01/12/2026')
    expect(old.getAttribute('title')).toBe('Plano Terra — descontinuado, vale até 01/12/2026')
    expect(old.hasAttribute('aria-label')).toBe(false)
    // "Vistos recentemente" fica sem selo.
    expect(screen.getAllByTestId('company-plan-badge')).toHaveLength(3)
  })

  it('filtro de plano (ZC-12): pela URL, só as empresas no plano; opções vêm dos planos das empresas', () => {
    window.history.replaceState(null, '', '/administracao/empresas?plano=lua')
    render(<CompanyHub mode="admin" />)
    expect(screen.getAllByRole('article').map((card) => card.getAttribute('aria-label'))).toEqual(['CRM Concessionárias'])
    expect(screen.getByText('Plano')).toBeTruthy()
    cleanup()
    window.history.replaceState(null, '', '/administracao/empresas?plano=lua,terra')
    render(<CompanyHub mode="admin" />)
    expect(screen.getAllByRole('article').map((card) => card.getAttribute('aria-label'))).toEqual(['CRM Concessionárias', 'CRM Antigo'])
  })

  it('carregando mostra os esqueletos; erro oferece tentar novamente', () => {
    mocks.registry = { ...mocks.registry, data: undefined, isLoading: true }
    render(<CompanyHub mode="admin" />)
    expect(screen.getAllByTestId('company-card-skeleton').length).toBeGreaterThan(0)
    cleanup()
    mocks.registry = { ...mocks.registry, isLoading: false, isError: true }
    render(<CompanyHub mode="admin" />)
    fireEvent.click(screen.getByText('Tentar novamente'))
    expect(mocks.registry.refetch).toHaveBeenCalled()
  })

  it('cadastro vazio: "Nenhuma empresa cadastrada" com "Criar a primeira empresa"', () => {
    mocks.registry.data = []
    render(<CompanyHub mode="admin" />)
    expect(screen.getByRole('heading', { name: 'Nenhuma empresa cadastrada' })).toBeTruthy()
    expect(screen.getByText('Criar a primeira empresa')).toBeTruthy()
  })
})
