/** @vitest-environment happy-dom */

import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'

const mocks = vi.hoisted(() => ({ query: vi.fn(), mutateAsync: vi.fn(), perms: new Set<string>() }))

vi.mock('framer-motion', async () => (await import('../../helpers/framer-motion')).framerMotionMock())
vi.mock('@/features/users/hooks/usePermissions', () => ({ usePermissions: () => ({ can: (key: string) => mocks.perms.has(key) }) }))
vi.mock('@/features/integrations/hooks/useSignupSettings', () => ({
  useSignupSettings: () => mocks.query(),
  useSaveSignupSettings: () => ({ mutateAsync: mocks.mutateAsync, isPending: false }),
}))
// Seletor nativo no lugar do Radix: o teste escolhe a opção como a pessoa escolheria.
vi.mock('@/components/zaturno/select', () => ({
  Select: ({ id, label, value, onValueChange, options, disabled }: { id: string; label: string; value: string; onValueChange: (v: string) => void; options: { value: string; label: string }[]; disabled?: boolean }) => (
    <label htmlFor={id}>
      {label}
      <select id={id} value={value} disabled={disabled} onChange={(event) => onValueChange(event.target.value)}>
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  ),
}))

import { NO_DEFAULT_ROLE, SignupSettingsCard } from '@/features/integrations/components/auth/SignupSettingsCard'

const VENDEDOR = 'b00000000000000000000000'
const DIRETORIA = 'd00000000000000000000000'
const settings = {
  defaultRoleId: VENDEDOR,
  version: 4,
  termosPublicados: true,
  roleOptions: [
    { id: DIRETORIA, nome: 'Diretoria', cor: 'azul' },
    { id: VENDEDOR, nome: 'Vendedor', cor: 'verde' },
  ],
}

beforeEach(() => {
  mocks.perms = new Set(['integrations.auth.view', 'integrations.auth.edit'])
  mocks.query.mockReturnValue({ data: settings, isLoading: false, isError: false, refetch: vi.fn() })
  mocks.mutateAsync.mockResolvedValue({ defaultRoleId: null, version: 5 })
})
afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

const select = () => screen.getByLabelText(/Perfil padrão de novos usuários/) as HTMLSelectElement

describe('Cadastro de novos usuários (integração Autenticação)', () => {
  it('mostra o perfil padrão atual; Salvar só com alteração', () => {
    render(<SignupSettingsCard />)
    expect(select().value).toBe(VENDEDOR)
    expect([...select().options].map((option) => option.text)).toEqual(['Sem perfil — cadastro indisponível', 'Diretoria', 'Vendedor'])
    expect(screen.getByRole('button', { name: 'Salvar' }).hasAttribute('disabled')).toBe(true)
  })

  it('troca de perfil: salva com a versão atual, sem aviso de acesso a todas as empresas (ZC-11)', async () => {
    render(<SignupSettingsCard />)
    fireEvent.change(select(), { target: { value: DIRETORIA } })
    expect(screen.queryByText('Acesso a todas as empresas')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    await waitFor(() => expect(mocks.mutateAsync).toHaveBeenCalledWith({ defaultRoleId: DIRETORIA, version: 4 }))
  })

  it('ZC-11: perfil salvo que deixou de valer (fora das opções): mostra "Sem perfil" e o cadastro fechado', () => {
    mocks.query.mockReturnValue({ data: { ...settings, defaultRoleId: 'f00000000000000000000000' }, isLoading: false, isError: false, refetch: vi.fn() })
    render(<SignupSettingsCard />)
    expect(select().value).toBe(NO_DEFAULT_ROLE)
    expect(screen.getByText('Cadastro fechado')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Salvar' }).hasAttribute('disabled')).toBe(true)
  })

  it('ZC-9: sem termos publicados, avisa que o cadastro está fechado mesmo com perfil padrão', () => {
    mocks.query.mockReturnValue({ data: { ...settings, termosPublicados: false }, isLoading: false, isError: false, refetch: vi.fn() })
    render(<SignupSettingsCard />)
    expect(screen.getByText(/Publique os termos de uso e a política de privacidade na integração Termos e privacidade/)).toBeTruthy()
  })

  it('fechar o cadastro ("Sem perfil") pede confirmação antes de salvar', async () => {
    render(<SignupSettingsCard />)
    fireEvent.change(select(), { target: { value: NO_DEFAULT_ROLE } })
    expect(screen.getByText('Cadastro fechado')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    expect(mocks.mutateAsync).not.toHaveBeenCalled()
    fireEvent.click(await screen.findByRole('button', { name: 'Fechar cadastros' }))
    await waitFor(() => expect(mocks.mutateAsync).toHaveBeenCalledWith({ defaultRoleId: null, version: 4 }))
  })

  it('só visualizar: seletor travado e sem Salvar; sem permissão de ver: nada', () => {
    mocks.perms = new Set(['integrations.auth.view'])
    const { unmount } = render(<SignupSettingsCard />)
    expect(select().disabled).toBe(true)
    expect(screen.queryByRole('button', { name: 'Salvar' })).toBeNull()
    unmount()
    mocks.perms = new Set()
    const { container } = render(<SignupSettingsCard />)
    expect(container.textContent).toBe('')
  })

  it('erro ao carregar: mensagem com tentar novamente', () => {
    const refetch = vi.fn()
    mocks.query.mockReturnValue({ data: undefined, isLoading: false, isError: true, error: new Error('x'), refetch })
    render(<SignupSettingsCard />)
    expect(screen.getByText('Não foi possível carregar o cadastro de novos usuários')).toBeTruthy()
  })
})
