/** @vitest-environment happy-dom */

import React from 'react'
import { act, cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { framerMotionMock } from '../../helpers/framer-motion'

const viewAs = vi.hoisted(() => ({
  state: null as null | { viewAs: Record<string, unknown>; label: { alvo: string; escolha?: string } },
  start: vi.fn(),
  stop: vi.fn(),
}))
const users = vi.hoisted(() => ({ result: {} as Record<string, unknown> }))

vi.mock('framer-motion', () => framerMotionMock())
vi.mock('@nandobfer/perfix/react', () => ({
  useViewAs: () => ({ state: viewAs.state, viewAs: viewAs.state?.viewAs ?? null, isSimulating: viewAs.state !== null, start: viewAs.start, stop: viewAs.stop }),
}))
vi.mock('@/features/view-as/hooks/useViewAsOptions', () => ({ useViewAsUsers: () => users.result }))

import { ViewAsBanner } from '@/features/view-as/components/ViewAsBanner'
import { ViewAsRoleStep } from '@/features/view-as/components/ViewAsRoleStep'
import { ViewAsUserStep } from '@/features/view-as/components/ViewAsUserStep'
import { filterBranches } from '@/features/view-as/components/ViewAsBranchStep'
import { useViewAsMenu } from '@/features/view-as/hooks/useViewAsMenu'
import { canAnyFromUser, companySlugFromPath, viewAsButtonLabel, viewAsDestination } from '@/features/view-as/utils/view-as-navigation'
import type { ViewAsRoleOption } from '@/features/view-as/schemas'

const role = (overrides: Partial<ViewAsRoleOption>): ViewAsRoleOption => ({ id: 'r1', slug: 'x', nome: 'Vendedor', cor: 'azul', posicao: 1, escopos: [], coringa: false, ...overrides })
const admin = role({ id: 'r0', nome: 'Administrador', coringa: true, posicao: 0 })
const gerente = role({ id: 'r2', nome: 'Gerente', escopos: ['empresa', 'filial'] })
const diretoria = role({ id: 'r3', nome: 'Diretoria', escopos: ['empresa'] })

beforeEach(() => {
  vi.clearAllMocks()
  viewAs.state = null
  users.result = { data: { items: [], total: 0 }, isPending: false, isError: false, isFetching: false, refetch: vi.fn(), term: '' }
})
afterEach(cleanup)

describe('menu "Visualizar como"', () => {
  it('perfil sem filial inicia a simulação e fecha; perfil com filial dentro de uma empresa abre a etapa da filial', () => {
    const { result } = renderHook(() => useViewAsMenu())
    act(() => result.current.setOpen(true))
    act(() => result.current.pickRole(diretoria, 'acme'))
    expect(viewAs.start).toHaveBeenCalledWith({ viewAs: { tipo: 'cargo', roleId: 'r3' }, label: { alvo: 'Diretoria' } })
    expect(result.current.open).toBe(false)

    act(() => result.current.setOpen(true))
    act(() => result.current.pickRole(gerente, 'acme'))
    expect(result.current.step).toBe('branch')
    act(() => result.current.pickBranch({ id: 'f1', nome: 'Centro' }))
    expect(viewAs.start).toHaveBeenLastCalledWith({ viewAs: { tipo: 'cargo', roleId: 'r2', escolhas: { filial: 'f1' } }, label: { alvo: 'Gerente', escolha: 'Centro' } })
  })

  it('no início (sem empresa) o perfil com filial começa sem filial (escolhida ao entrar numa empresa)', () => {
    const { result } = renderHook(() => useViewAsMenu())
    act(() => result.current.pickRole(gerente, null))
    expect(viewAs.start).toHaveBeenCalledWith({ viewAs: { tipo: 'cargo', roleId: 'r2' }, label: { alvo: 'Gerente' } })
  })

  it('escolher o Administrador (coringa) encerra a simulação', () => {
    viewAs.state = { viewAs: { tipo: 'cargo', roleId: 'r3' }, label: { alvo: 'Diretoria' } }
    const { result } = renderHook(() => useViewAsMenu())
    act(() => result.current.pickRole(admin, 'acme'))
    expect(viewAs.stop).toHaveBeenCalled()
    expect(viewAs.start).not.toHaveBeenCalled()
  })

  it('selecionar usuário simula exatamente aquele usuário', () => {
    const { result } = renderHook(() => useViewAsMenu())
    act(() => result.current.pickUser({ id: 'u9', nome: 'Bia' }))
    expect(viewAs.start).toHaveBeenCalledWith({ viewAs: { tipo: 'usuario', userId: 'u9' }, label: { alvo: 'Bia' } })
  })
})

describe('etapas', () => {
  it('perfis + a opção fixa "Selecionar usuário"', () => {
    const onPickRole = vi.fn()
    const onSelectUser = vi.fn()
    render(<ViewAsRoleStep roles={[admin, gerente]} isLoading={false} isError={false} onRetry={vi.fn()} activeRoleId={null} onPickRole={onPickRole} onSelectUser={onSelectUser} />)
    fireEvent.click(screen.getByText('Gerente'))
    expect(onPickRole).toHaveBeenCalledWith(gerente)
    fireEvent.click(screen.getByText('Selecionar usuário'))
    expect(onSelectUser).toHaveBeenCalled()
  })

  it('erro ao carregar perfis oferece "Tentar novamente"', () => {
    const onRetry = vi.fn()
    render(<ViewAsRoleStep roles={undefined} isLoading={false} isError onRetry={onRetry} activeRoleId={null} onPickRole={vi.fn()} onSelectUser={vi.fn()} />)
    fireEvent.click(screen.getByText('Tentar novamente'))
    expect(onRetry).toHaveBeenCalled()
  })

  it('usuários: nome, e-mail e cargos; escolher chama onPick', () => {
    users.result = { ...users.result, data: { items: [{ id: 'u1', nome: 'Ana Souza', email: 'ana@x.com', cargos: [{ id: 'r1', nome: 'Vendedor', cor: 'azul' }] }], total: 1 } }
    const onPick = vi.fn()
    render(<ViewAsUserStep activeUserId={null} onBack={vi.fn()} onPick={onPick} />)
    expect(screen.getByText('ana@x.com')).toBeTruthy()
    expect(screen.getByText('Vendedor')).toBeTruthy()
    fireEvent.click(screen.getByText('Ana Souza'))
    expect(onPick).toHaveBeenCalledWith(expect.objectContaining({ id: 'u1' }))
  })

  it('usuários: vazio com e sem busca, carregando e erro', () => {
    users.result = { ...users.result, term: 'zé' }
    const { unmount } = render(<ViewAsUserStep activeUserId={null} onBack={vi.fn()} onPick={vi.fn()} />)
    expect(screen.getByText('Nenhum usuário encontrado para “zé”')).toBeTruthy()
    unmount()

    users.result = { ...users.result, term: '' }
    const second = render(<ViewAsUserStep activeUserId={null} onBack={vi.fn()} onPick={vi.fn()} />)
    expect(screen.getByText('Nenhum usuário ativo')).toBeTruthy()
    second.unmount()

    users.result = { ...users.result, isPending: true, data: undefined }
    const third = render(<ViewAsUserStep activeUserId={null} onBack={vi.fn()} onPick={vi.fn()} />)
    expect(screen.getByTestId('view-as-users-loading')).toBeTruthy()
    third.unmount()

    const refetch = vi.fn()
    users.result = { ...users.result, isPending: false, isError: true, refetch }
    render(<ViewAsUserStep activeUserId={null} onBack={vi.fn()} onPick={vi.fn()} />)
    fireEvent.click(screen.getByText('Tentar novamente'))
    expect(refetch).toHaveBeenCalled()
  })

  it('filiais: busca por nome ou código, sem acento', () => {
    const branches = [{ id: 'f1', nome: 'São Paulo', codigo: 'SP01' }, { id: 'f2', nome: 'Curitiba', codigo: 'PR02' }]
    expect(filterBranches(branches, 'sao').map((b) => b.id)).toEqual(['f1'])
    expect(filterBranches(branches, 'pr0').map((b) => b.id)).toEqual(['f2'])
    expect(filterBranches(branches, '')).toHaveLength(2)
  })
})

describe('faixa de simulação', () => {
  it('sem simulação não aparece', () => {
    const { container } = render(<ViewAsBanner needsBranch={false} onChooseBranch={vi.fn()} />)
    expect(container.textContent).toBe('')
  })

  it('mostra o alvo e a filial e sai da simulação', () => {
    viewAs.state = { viewAs: { tipo: 'cargo', roleId: 'r2' }, label: { alvo: 'Gerente', escolha: 'Centro' } }
    render(<ViewAsBanner needsBranch={false} onChooseBranch={vi.fn()} />)
    expect(screen.getByRole('status').textContent).toContain('Visualizando como Gerente na filial Centro')
    fireEvent.click(screen.getByText('Sair da simulação'))
    expect(viewAs.stop).toHaveBeenCalled()
  })

  it('perfil com filial em outra empresa pede a filial desta empresa', () => {
    viewAs.state = { viewAs: { tipo: 'cargo', roleId: 'r2' }, label: { alvo: 'Gerente', escolha: 'Centro' } }
    const onChooseBranch = vi.fn()
    render(<ViewAsBanner needsBranch onChooseBranch={onChooseBranch} />)
    expect(screen.getByRole('status').textContent).not.toContain('na filial Centro')
    fireEvent.click(screen.getByText('Escolha a filial nesta empresa'))
    expect(onChooseBranch).toHaveBeenCalled()
  })
})

describe('navegação ao trocar a simulação', () => {
  const allows = (...granted: string[]) => (keys: readonly string[]) => keys.some((key) => granted.includes(key))

  it('vai ao Dashboard da empresa atual se o novo contexto a acessa; senão para o início', () => {
    expect(viewAsDestination('acme', [{ slug: 'acme' }], allows('dashboard.view'))).toBe('/acme/dashboard')
    expect(viewAsDestination('acme', [{ slug: 'beta' }], allows('dashboard.view'))).toBe('/inicio')
    expect(viewAsDestination(null, [{ slug: 'acme' }], allows('dashboard.view'))).toBe('/inicio')
  })

  it('regressão #225: perfil sem dashboard.view vai para a primeira tela permitida, nunca para o Dashboard', () => {
    expect(viewAsDestination('acme', [{ slug: 'acme' }], allows('funnel.view'))).toBe('/acme/funil')
    expect(viewAsDestination('acme', [{ slug: 'acme' }], allows())).toBe('/inicio')
    expect(viewAsDestination('acme', null, allows('dashboard.view'))).toBe('/inicio')
  })

  it('canAnyFromUser usa os cargos ativos devolvidos por /users/me', () => {
    const cargo = (permissoes: string[], ativo = true) => ({ _id: 'r', slug: 'r', nome: 'R', cor: 'cinza', posicao: 1, ativo, permissoes })
    const canAny = canAnyFromUser({ cargos: [cargo(['funnel.view']), cargo(['dashboard.view'], false)] } as never)
    expect(canAny(['funnel.view'])).toBe(true)
    expect(canAny(['dashboard.view'])).toBe(false)
    expect(canAnyFromUser(null)(['funnel.view'])).toBe(false)
  })

  it('slug só na área da empresa; rótulo do botão', () => {
    expect(companySlugFromPath('/acme/funil')).toBe('acme')
    expect(companySlugFromPath('/administracao/usuarios')).toBeNull()
    expect(companySlugFromPath('/')).toBeNull()
    expect(viewAsButtonLabel(null)).toBe('Visualizar como')
    expect(viewAsButtonLabel({ label: { alvo: 'Ana' } })).toBe('Como Ana')
  })
})
