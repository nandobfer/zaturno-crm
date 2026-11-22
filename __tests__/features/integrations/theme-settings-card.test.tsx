/** @vitest-environment happy-dom */

import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, createEvent, fireEvent, render, screen, waitFor, within } from '@testing-library/react'

const mocks = vi.hoisted(() => ({ query: vi.fn(), saveColor: vi.fn(), upload: vi.fn(), reset: vi.fn(), perms: new Set<string>() }))

vi.mock('framer-motion', async () => (await import('../../helpers/framer-motion')).framerMotionMock())
vi.mock('@/features/users/hooks/usePermissions', () => ({ usePermissions: () => ({ can: (key: string) => mocks.perms.has(key) }) }))
vi.mock('@/features/platform-theme/hooks/usePlatformThemeSettings', () => ({
  usePlatformThemeSettings: () => mocks.query(),
  useSavePlatformThemeColor: () => ({ mutateAsync: mocks.saveColor, isPending: false }),
  useUploadPlatformAsset: () => ({ mutate: mocks.upload, isPending: false }),
  useResetPlatformAsset: () => ({ mutateAsync: mocks.reset, isPending: false }),
}))

import { ThemeSettingsCard } from '@/features/integrations/components/tema/ThemeSettingsCard'
import { DEFAULT_PLATFORM_PRIMARY, derivePlatformTheme } from '@/lib/platform-theme/derive'

const asset = (url: string | null, personalizado = false) => ({ url, personalizado, atualizadoEm: personalizado ? '2026-11-20T10:00:00.000Z' : null })
const settings = (primaria: string | null) => ({
  primaria,
  version: 3,
  assets: {
    logoNome: asset('/api/platform-theme/assets/logoNome?v=1', true),
    logoNomeClaro: asset(null),
    icone: asset('/brand/zaturno-favicon-512.png'),
    iconeTransparente: asset('/brand/zaturno-icone-transparente.webp'),
    iconeTransparenteClaro: asset('/brand/zaturno-icone-transparente-escuro.webp'),
  },
})

beforeEach(() => {
  mocks.perms = new Set(['integrations.tema.view', 'integrations.tema.edit'])
  mocks.query.mockReturnValue({ data: settings(null), isLoading: false, isError: false, refetch: vi.fn() })
  mocks.saveColor.mockResolvedValue({ primaria: '#2196F3', version: 4 })
})
afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

const hex = () => screen.getByLabelText('Cor primária') as HTMLInputElement
const preview = () => screen.getByTestId('platform-theme-preview')

describe('integração Tema', () => {
  it('sem cor salva: a de fábrica no campo e na prévia; Salvar e Voltar ao padrão desabilitados', () => {
    render(<ThemeSettingsCard />)
    expect(hex().value).toBe(DEFAULT_PLATFORM_PRIMARY)
    expect(within(preview()).getByText(DEFAULT_PLATFORM_PRIMARY)).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Salvar' }).hasAttribute('disabled')).toBe(true)
    expect(screen.getByRole('button', { name: 'Voltar ao padrão' }).hasAttribute('disabled')).toBe(true)
  })

  it('a prévia acompanha a cor ainda não salva; salvar pede confirmação e manda a versão atual', async () => {
    render(<ThemeSettingsCard />)
    fireEvent.change(hex(), { target: { value: '#2196f3' } })
    const expected = derivePlatformTheme('#2196F3')
    await waitFor(() => expect(within(preview()).getByText(expected.brand.light.bold)).toBeTruthy())
    expect(within(preview()).getByText(expected.panel.bg)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    expect(mocks.saveColor).not.toHaveBeenCalled()
    const dialog = await screen.findByRole('alertdialog')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Aplicar cor' }))
    await waitFor(() => expect(mocks.saveColor).toHaveBeenCalledWith({ primaria: '#2196F3', version: 3 }))
  })

  it('cor salva + "Voltar ao padrão": volta ao neon e salva como null (cor de fábrica)', async () => {
    mocks.query.mockReturnValue({ data: settings('#E53935'), isLoading: false, isError: false, refetch: vi.fn() })
    render(<ThemeSettingsCard />)
    expect(hex().value).toBe('#E53935')
    fireEvent.click(screen.getByRole('button', { name: 'Voltar ao padrão' }))
    await waitFor(() => expect(hex().value).toBe(DEFAULT_PLATFORM_PRIMARY))
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Aplicar cor' }))
    await waitFor(() => expect(mocks.saveColor).toHaveBeenCalledWith({ primaria: null, version: 3 }))
  })

  it('enviar um logo (dados novos, mesma versão da cor) não descarta a cor ainda não salva', async () => {
    const { rerender } = render(<ThemeSettingsCard />)
    fireEvent.change(hex(), { target: { value: '#2196F3' } })
    const after = settings(null)
    after.assets.icone = asset('/api/platform-theme/assets/icone?v=2', true)
    mocks.query.mockReturnValue({ data: after, isLoading: false, isError: false, refetch: vi.fn() })
    rerender(<ThemeSettingsCard />)
    expect(hex().value).toBe('#2196F3')
    expect(within(screen.getByTestId('platform-asset-icone')).getByRole('button', { name: 'Restaurar padrão' })).toBeTruthy()
  })

  it('dentro do formulário da integração (como na página): sem form aninhado, Salvar abre a confirmação e não envia a página', async () => {
    const outerSubmit = vi.fn((event: React.FormEvent) => event.preventDefault())
    const { container } = render(
      <form onSubmit={outerSubmit}>
        <ThemeSettingsCard />
      </form>,
    )
    expect(container.querySelectorAll('form form')).toHaveLength(0)
    fireEvent.change(hex(), { target: { value: '#2196F3' } })
    const salvar = screen.getByRole('button', { name: 'Salvar' })
    expect(salvar.getAttribute('type')).toBe('button')
    fireEvent.click(salvar)
    const dialog = await screen.findByRole('alertdialog')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Aplicar cor' }))
    await waitFor(() => expect(mocks.saveColor).toHaveBeenCalledWith({ primaria: '#2196F3', version: 3 }))
    expect(outerSubmit).not.toHaveBeenCalled()
  })

  it('Enter no hexadecimal pede a confirmação da cor e não envia o formulário da integração', async () => {
    const outerSubmit = vi.fn((event: React.FormEvent) => event.preventDefault())
    render(
      <form onSubmit={outerSubmit}>
        <ThemeSettingsCard />
      </form>,
    )
    // O happy-dom não faz o envio implícito do Enter: o que impede o navegador de enviar a página é o preventDefault.
    const enter = () => {
      const event = createEvent.keyDown(hex(), { key: 'Enter' })
      fireEvent(hex(), event)
      return event.defaultPrevented
    }
    expect(enter()).toBe(true)
    expect(screen.queryByRole('alertdialog')).toBeNull()
    fireEvent.change(hex(), { target: { value: '#2196F3' } })
    await waitFor(() => expect(screen.getByRole('button', { name: 'Salvar' }).hasAttribute('disabled')).toBe(false))
    expect(enter()).toBe(true)
    expect(await screen.findByRole('alertdialog')).toBeTruthy()
    expect(outerSubmit).not.toHaveBeenCalled()
  })

  it('hexadecimal inválido: mensagem em pt-BR e Salvar travado', async () => {
    render(<ThemeSettingsCard />)
    fireEvent.change(hex(), { target: { value: 'verde' } })
    expect(await screen.findByText('Informe a cor no formato #RRGGBB')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Salvar' }).hasAttribute('disabled')).toBe(true)
  })

  it('arquivos: enviado com Trocar/Restaurar padrão (confirmado); versão clara sem envio usa o principal escurecido', async () => {
    render(<ThemeSettingsCard />)
    const logo = screen.getByTestId('platform-asset-logoNome')
    expect(within(logo).getByRole('button', { name: 'Trocar' })).toBeTruthy()
    fireEvent.click(within(logo).getByRole('button', { name: 'Restaurar padrão' }))
    fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Restaurar padrão' }))
    await waitFor(() => expect(mocks.reset).toHaveBeenCalled())
    const light = screen.getByTestId('platform-asset-logoNomeClaro')
    expect(within(light).getByRole('img').classList.contains('brightness-0')).toBe(true)
    expect(within(light).getByRole('img').getAttribute('src')).toBe('/brand/zaturno-logo-nome.webp')
    expect(within(screen.getByTestId('platform-asset-icone')).queryByRole('button', { name: 'Restaurar padrão' })).toBeNull()
  })

  it('só visualizar: sem Salvar nem envio; sem permissão de ver: nada', () => {
    mocks.perms = new Set(['integrations.tema.view'])
    const { unmount } = render(<ThemeSettingsCard />)
    expect(hex().closest('fieldset')?.disabled).toBe(true)
    expect(screen.queryByRole('button', { name: 'Salvar' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Trocar' })).toBeNull()
    unmount()
    mocks.perms = new Set()
    const { container } = render(<ThemeSettingsCard />)
    expect(container.textContent).toBe('')
  })

  it('carregando: esqueleto; erro: mensagem com tentar novamente', () => {
    mocks.query.mockReturnValue({ data: undefined, isLoading: true, isError: false, refetch: vi.fn() })
    const { unmount, container } = render(<ThemeSettingsCard />)
    expect(container.querySelector('[data-slot="skeleton"], .animate-pulse, [aria-busy]')).toBeTruthy()
    unmount()
    const refetch = vi.fn()
    mocks.query.mockReturnValue({ data: undefined, isLoading: false, isError: true, error: new Error('x'), refetch })
    render(<ThemeSettingsCard />)
    expect(screen.getAllByText('Não foi possível carregar o tema').length).toBeGreaterThan(0)
    fireEvent.click(screen.getAllByRole('button', { name: /Tentar novamente/ })[0]!)
    expect(refetch).toHaveBeenCalled()
  })
})
