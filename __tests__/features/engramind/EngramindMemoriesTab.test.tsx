/** @vitest-environment happy-dom */

import React from 'react'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { framerMotionMock } from '../../helpers/framer-motion'

const mocks = vi.hoisted(() => ({
  get: vi.fn(),
  pathname: '/administracao/integracoes/engramind/memorias',
  providerProps: [] as Array<Record<string, unknown>>,
}))

vi.mock('framer-motion', () => framerMotionMock())
vi.mock('@xyflow/react/dist/style.css', () => ({}))
vi.mock('next/navigation', () => ({ usePathname: () => mocks.pathname, useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), useSearchParams: () => new URLSearchParams() }))
vi.mock('next/link', () => ({ default: ({ children, href }: { children: React.ReactNode; href: string }) => <a href={href}>{children}</a> }))
vi.mock('@engramind/client/react', async (importOriginal) => ({
  ...((await importOriginal()) as Record<string, unknown>),
  EngramindProvider: ({ children, ...props }: Record<string, unknown> & { children: React.ReactNode }) => {
    mocks.providerProps.push(props)
    return <>{children}</>
  },
  EngramindNetwork: () => <div data-testid="network" />,
  ChannelDetail: ({ slug }: { slug: string }) => <div data-testid="channel">{slug}</div>,
}))
vi.mock('@/lib/api', () => ({
  api: { get: mocks.get },
  apiErrorMessage: (error: unknown, fallback: string) => (error as { response?: { data?: { error?: string } } })?.response?.data?.error ?? fallback,
}))

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { EngramindMemoriesTab } from '@/features/engramind/components/memories/EngramindMemoriesTab'
import { APP_UNIVERSE_LABELS_PATH } from '@/features/engramind/display/app-universe'

/** Aba "Memórias" do Engramind (ZC-71): estados da rede do app inteiro, só leitura. */

const LABELS = { 'zaturno/empresas/aaaaaaaaaaaaaaaaaaaaaaaa': { prefix: 'Empresa · ', title: 'Acme Ltda', hint: 'Memórias na empresa Acme Ltda' } }
const ok = (data: unknown) => ({ data: { success: true, data } })
const failure = (status: number, code: string, error: string) => Object.assign(new Error(error), { response: { status, data: { success: false, code, error } } })

function mount(configured = true) {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <EngramindMemoriesTab configured={configured} />
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.providerProps = []
  mocks.pathname = '/administracao/integracoes/engramind/memorias'
})
afterEach(cleanup)

describe('aba Memórias do Engramind', () => {
  it('sem URL base ou token do app: "não configurado" com o atalho para a aba Geral, sem consultar', () => {
    mount(false)
    expect(screen.getByText('Rede de memórias não configurada')).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Abrir a aba Geral' }).getAttribute('href')).toBe('/administracao/integracoes/engramind/geral')
    expect(mocks.get).not.toHaveBeenCalled()
  })

  it('carregando: esqueleto até os rótulos chegarem', async () => {
    mocks.get.mockReturnValue(new Promise(() => undefined))
    const { container } = mount()
    expect(screen.queryByTestId('network')).toBeNull()
    expect(container.textContent).toBe('')
    expect(mocks.get).toHaveBeenCalledWith(APP_UNIVERSE_LABELS_PATH)
  })

  it('com canais: a rede do app com os nomes legíveis e sem o slug técnico', async () => {
    mocks.get.mockResolvedValue(ok(LABELS))
    mount()
    expect(await screen.findByTestId('network')).toBeTruthy()
    const props = mocks.providerProps.at(-1)!
    expect(props.mode).toBe('app')
    expect(props.hideChannelSlug).toBe(true)
    expect(JSON.stringify([...(props.channelLabels as Map<string, unknown>).values()])).toContain('Acme Ltda')
  })

  it('canal pelo caminho (.../memorias/canais/<slug>) abre o detalhe do canal', async () => {
    mocks.pathname = '/administracao/integracoes/engramind/memorias/canais/zaturno%2Fempresas%2Faaaaaaaaaaaaaaaaaaaaaaaa'
    mocks.get.mockResolvedValue(ok(LABELS))
    mount()
    expect((await screen.findByTestId('channel')).textContent).toContain('aaaaaaaaaaaaaaaaaaaaaaaa')
  })

  it('sem canais: vazio com o motivo', async () => {
    mocks.get.mockResolvedValue(ok({}))
    mount()
    expect(await screen.findByText('Nenhum canal de memórias ainda')).toBeTruthy()
    expect(screen.queryByTestId('network')).toBeNull()
  })

  it('perfil sem acesso: o motivo, nunca uma lista parcial', async () => {
    mocks.get.mockRejectedValue(failure(403, 'ENGRAMIND_MEMORIES_FORBIDDEN', 'Ver a rede de memórias exige visualizar a integração de Inteligência artificial e acesso a todas as empresas.'))
    mount()
    expect(await screen.findByText('Memórias indisponíveis para o seu perfil')).toBeTruthy()
    expect(screen.getByText(/acesso a todas as empresas/)).toBeTruthy()
    expect(screen.queryByTestId('network')).toBeNull()
  })

  it('token recusado ou serviço fora: erro com "Tentar novamente", que consulta de novo', async () => {
    mocks.get.mockRejectedValueOnce(failure(401, 'ENGRAMIND_UNAUTHORIZED', 'Token inválido.')).mockResolvedValueOnce(ok(LABELS))
    mount()
    expect(await screen.findByText('Não foi possível carregar a rede de memórias')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Tentar novamente' }))
    await waitFor(() => expect(screen.getByTestId('network')).toBeTruthy())
    expect(mocks.get).toHaveBeenCalledTimes(2)
  })
})
