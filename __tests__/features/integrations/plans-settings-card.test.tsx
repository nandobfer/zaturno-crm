/** @vitest-environment happy-dom */

import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'

const mocks = vi.hoisted(() => ({ query: vi.fn(), save: vi.fn(), updateIntegration: vi.fn(), perms: new Set<string>(), products: vi.fn(), sync: vi.fn() }))

vi.mock('framer-motion', async () => (await import('../../helpers/framer-motion')).framerMotionMock())
vi.mock('@/features/users/hooks/usePermissions', () => ({ usePermissions: () => ({ can: (key: string) => mocks.perms.has(key) }) }))
vi.mock('@/features/layout/hooks/useUnsavedChangesGuard', () => ({
  useUnsavedChangesGuard: () => ({ guard: (action: () => void) => action(), dialog: { open: false, saving: false, onContinue: vi.fn(), onDiscard: vi.fn() } }),
}))
vi.mock('next/link', () => ({ default: ({ children, ...props }: { children: React.ReactNode }) => <a {...props}>{children}</a> }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }), usePathname: () => '/administracao/integracoes/planos', useSearchParams: () => new URLSearchParams() }))
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }))
// Cabeçalho da central (`@nandobfer/integracoes`, ZC-71): fora do escopo deste card.
vi.mock('@nandobfer/integracoes/react', async (original) => ({
  ...(await original<typeof import('@nandobfer/integracoes/react')>()),
  DetailHeader: () => null,
}))
vi.mock('@/features/plans/hooks/usePlansRealtime', () => ({ usePlansRealtime: vi.fn() }))
vi.mock('@/features/plans/hooks/usePlans', () => ({
  usePlansSettings: () => mocks.query(),
  useSavePlans: () => ({ mutateAsync: mocks.save, isPending: false }),
}))

vi.mock('@/features/billing/hooks/usePaymentsAdmin', () => ({
  usePlanProducts: () => mocks.products(),
  useSyncProducts: () => ({ mutate: mocks.sync, isPending: false }),
}))

import { PlansSettingsCard } from '@/features/integrations/components/planos/PlansSettingsCard'
import { CrmEditorForm } from '@/features/integrations/components/detail/CrmEditorForm'
import { getIntegrationDef } from '@/lib/integrations/catalog'

/**
 * Página da integração Planos de verdade (o editor do CRM dentro da central): o card com o rodapé único
 * "Desfazer"/"Salvar". `geralAlterado` simula o rascunho da integração (Geral) já alterado.
 */
function Page({ geralAlterado }: { geralAlterado: boolean }) {
  const [dirty, setDirty] = React.useState(geralAlterado)
  return (
    <CrmEditorForm
      def={getIntegrationDef('planos')}
      data={{ id: 'planos', publicValues: {}, secrets: {}, capabilities: { edit: true } } as never}
      draft={{ swaggerUrl: '', publicValues: {}, secrets: {} } as never}
      setDraft={vi.fn()}
      dirty={dirty}
      pending={false}
      readOnly={false}
      capabilities={{ edit: true, explore: false, test: true, logs: true, run: false, reveal: true }}
      onSave={async () => {
        try {
          await mocks.updateIntegration()
          setDirty(false)
          return true
        } catch {
          return false
        }
      }}
      onUndo={() => setDirty(false)}
    />
  )
}
const renderPage = (geralAlterado = false) => render(<Page geralAlterado={geralAlterado} />)

const plan = (id: string, over: Record<string, unknown> = {}) => ({
  id,
  nome: `Plano ${id}`,
  publico: '',
  precoMensal: 100,
  precoAnualMensal: 90,
  precoAnualTotal: 1080,
  beneficios: [{ rotulo: 'Até 100 clientes', feature: 'clientes', valor: 100 }],
  destaque: false,
  padrao: false,
  ativo: true,
  ...over,
})
const limiares = { alerta: 80, critico: 95 }
const settings = (planos: unknown[]) => ({ data: { planos, limiares, textoBotaoAssinatura: 'Assinar', version: 5 }, isLoading: false, isError: false, refetch: vi.fn() })

beforeEach(() => {
  mocks.perms = new Set(['integrations.planos.view', 'integrations.planos.edit'])
  mocks.query.mockReturnValue(settings([plan('a', { destaque: true, padrao: true })]))
  mocks.save.mockResolvedValue({ planos: [], limiares, version: 6 })
  mocks.products.mockReturnValue({ data: { disponivel: false, modo: null, leituraGatewayFalhou: false, planos: [] }, isLoading: false, isError: false, refetch: vi.fn() })
  window.matchMedia = ((query: string) => ({ matches: false, media: query, onchange: null, addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false })) as unknown as typeof window.matchMedia
})
afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

const saveButton = () => screen.getByRole('button', { name: 'Salvar' })

describe('integração Planos (ZC-9/ZC-12)', () => {
  it('lista os planos com os preços e selos; o plano padrão não pode ser excluído nem desativado', () => {
    renderPage()
    expect(screen.getByText('Plano a')).toBeTruthy()
    expect(screen.getByText(/R\$ 100\/mês · R\$ 1\.080\/ano · 1 benefício/)).toBeTruthy()
    expect(screen.getByText('Mais escolhido')).toBeTruthy()
    expect(screen.getByText('Plano padrão')).toBeTruthy()
    const locked = 'O plano padrão não pode ser excluído nem desativado. Marque outro plano como padrão antes.'
    expect(screen.getByRole('button', { name: locked }).hasAttribute('disabled')).toBe(true)
    expect(screen.getByRole('switch', { name: locked }).hasAttribute('disabled')).toBe(true)
    expect(saveButton().hasAttribute('disabled')).toBe(true)
  })

  it('plano tudo em 0 aparece como "Grátis"', () => {
    mocks.query.mockReturnValue(settings([plan('a', { padrao: true, precoMensal: 0, precoAnualMensal: 0, precoAnualTotal: 0 })]))
    renderPage()
    expect(screen.getByText(/Grátis · 1 benefício/)).toBeTruthy()
  })

  it('anual: digitar o total do ano calcula o valor por mês (÷12, 2 casas) e vice-versa', async () => {
    renderPage()
    fireEvent.click(screen.getByRole('button', { name: 'Editar o plano Plano a' }))
    const dialog = await screen.findByRole('dialog')
    const monthly = within(dialog).getByLabelText(/Por mês no anual/) as HTMLInputElement
    const total = within(dialog).getByLabelText(/Total do ano/) as HTMLInputElement
    expect(monthly.value).toBe('90,00')
    fireEvent.change(total, { target: { value: '100,00' } })
    await waitFor(() => expect(monthly.value).toBe('8,33'))
    fireEvent.change(monthly, { target: { value: '45,00' } })
    await waitFor(() => expect(total.value).toBe('540,00'))
  })

  it('limiares no slider de dois pontos salvam pelo mesmo rodapé, com a versão', async () => {
    renderPage()
    expect(screen.getByText('Limiares de alerta')).toBeTruthy()
    const yellow = screen.getByRole('slider', { name: 'Amarelo a partir de (%)' })
    expect(yellow.getAttribute('aria-valuenow')).toBe('80')
    fireEvent.keyDown(yellow, { key: 'ArrowLeft' })
    expect(saveButton().hasAttribute('disabled')).toBe(false)
    fireEvent.click(saveButton())
    await waitFor(() => expect(mocks.save).toHaveBeenCalledWith(expect.objectContaining({ limiares: { alerta: 79, critico: 95 }, version: 5 })))
  })

  it('ZC-23: texto do botão de assinatura entra no mesmo rascunho e salva pelo rodapé; vazio é recusado com a mensagem', async () => {
    renderPage()
    const field = screen.getByLabelText('Texto do botão de assinatura') as HTMLInputElement
    expect(field.value).toBe('Assinar')
    fireEvent.change(field, { target: { value: '' } })
    expect(screen.getByText('Informe o texto do botão')).toBeTruthy()
    fireEvent.change(field, { target: { value: 'Quero este' } })
    expect(saveButton().hasAttribute('disabled')).toBe(false)
    fireEvent.click(saveButton())
    await waitFor(() => expect(mocks.save).toHaveBeenCalledWith(expect.objectContaining({ textoBotaoAssinatura: 'Quero este', version: 5 })))
  })

  it('ZC-23: produtos no gateway por plano e ciclo (versão, estado, preço × gateway) e "Sincronizar produtos"', () => {
    mocks.products.mockReturnValue({
      data: {
        disponivel: true,
        modo: 'teste',
        leituraGatewayFalhou: false,
        planos: [
          {
            planoId: 'a',
            planoNome: 'Plano a',
            slots: [
              { slot: 'mensal', precoPlanoCentavos: 10000, ref: { productId: 'prod_1', versao: 2, estado: 'sincronizado', motivo: null, precoCentavos: 10000 }, precoGatewayCentavos: 10000 },
              { slot: 'anual', precoPlanoCentavos: 108000, ref: { productId: null, versao: 1, estado: 'falha', motivo: 'O gateway recusou: x', precoCentavos: 108000 }, precoGatewayCentavos: null },
              { slot: 'vaga', precoPlanoCentavos: 0, ref: null, precoGatewayCentavos: null },
            ],
          },
        ],
      },
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
    })
    render(<PlansSettingsCard />)
    const block = within(screen.getByTestId('plans-products'))
    expect(block.getByText('Produtos no gateway (Modo Teste)')).toBeTruthy()
    expect(block.getByText('Sincronizado')).toBeTruthy()
    expect(block.getByText('Falha')).toBeTruthy()
    expect(block.getByText('O gateway recusou: x')).toBeTruthy()
    expect(block.getByText('Sem preço, sem produto')).toBeTruthy()
    fireEvent.click(block.getByRole('button', { name: 'Sincronizar produtos' }))
    expect(mocks.sync).toHaveBeenCalled()
  })

  it('adicionar plano pelo formulário e salvar a lista inteira com a versão atual; o selo sai do plano anterior', async () => {
    renderPage()
    fireEvent.click(screen.getByRole('button', { name: 'Adicionar plano' }))
    const dialog = await screen.findByRole('dialog')
    fireEvent.change(within(dialog).getByLabelText(/^Nome/), { target: { value: 'Rede' } })
    fireEvent.change(within(dialog).getByLabelText(/^Rótulo do benefício 1/), { target: { value: '3 usuários incluídos' } })
    fireEvent.click(within(dialog).getByRole('switch', { name: /Mais escolhido/ }))
    fireEvent.click(within(dialog).getByRole('button', { name: 'Adicionar' }))
    await waitFor(() => expect(screen.getByText('Rede')).toBeTruthy())
    fireEvent.click(saveButton())
    await waitFor(() => expect(mocks.save).toHaveBeenCalledTimes(1))
    const sent = mocks.save.mock.calls[0]![0] as { planos: Array<{ nome: string; destaque: boolean; padrao: boolean; beneficios: unknown[] }>; version: number }
    expect(sent.version).toBe(5)
    expect(sent.planos.map((item) => [item.nome, item.destaque, item.padrao])).toEqual([['Plano a', false, true], ['Rede', true, false]])
    expect(sent.planos[1]!.beneficios).toEqual([{ rotulo: '3 usuários incluídos', feature: 'usuarios', valor: 1 }])
  })

  it('formulário recusa plano sem nome ou sem benefício (nada entra na lista)', async () => {
    renderPage()
    fireEvent.click(screen.getByRole('button', { name: 'Adicionar plano' }))
    const dialog = await screen.findByRole('dialog')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Adicionar' }))
    expect(await within(dialog).findByText('Informe o nome do plano')).toBeTruthy()
    expect(within(dialog).getByText('Descreva o benefício')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Salvar', hidden: true }).hasAttribute('disabled')).toBe(true)
  })

  it('inativar e excluir (com confirmação) só valem ao salvar', async () => {
    mocks.query.mockReturnValue(settings([plan('a'), plan('b'), plan('c', { padrao: true })]))
    renderPage()
    fireEvent.click(screen.getByRole('switch', { name: 'Plano Plano a ativo' }))
    expect(screen.getByText('Inativo')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Excluir o plano Plano b' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Excluir' }))
    await waitFor(() => expect(screen.queryByText('Plano b')).toBeNull())
    expect(mocks.save).not.toHaveBeenCalled()
    fireEvent.click(saveButton())
    await waitFor(() => expect(mocks.save).toHaveBeenCalledWith({ planos: [expect.objectContaining({ id: 'a', ativo: false }), expect.objectContaining({ id: 'c' })], limiares, textoBotaoAssinatura: 'Assinar', version: 5 }))
  })

  it('a página tem um só "Desfazer" e um só "Salvar": os do rodapé, que também valem para os planos', async () => {
    mocks.query.mockReturnValue(settings([plan('a'), plan('b', { padrao: true })]))
    renderPage()
    expect(screen.getAllByRole('button', { name: 'Salvar' })).toHaveLength(1)
    expect(screen.getAllByRole('button', { name: 'Desfazer' })).toHaveLength(1)
    fireEvent.click(screen.getByRole('switch', { name: 'Plano Plano a ativo' }))
    expect(saveButton().hasAttribute('disabled')).toBe(false)
    fireEvent.click(screen.getByRole('button', { name: 'Desfazer' }))
    await waitFor(() => expect(screen.queryByText('Inativo')).toBeNull())
    expect(saveButton().hasAttribute('disabled')).toBe(true)
    expect(mocks.save).not.toHaveBeenCalled()
    expect(mocks.updateIntegration).not.toHaveBeenCalled()
  })

  it('com o Geral e os planos alterados, o "Salvar" do rodapé grava os dois, primeiro o Geral', async () => {
    mocks.updateIntegration.mockResolvedValue({})
    mocks.query.mockReturnValue(settings([plan('a'), plan('b', { padrao: true })]))
    renderPage(true)
    fireEvent.click(screen.getByRole('switch', { name: 'Plano Plano a ativo' }))
    fireEvent.click(saveButton())
    await waitFor(() => expect(mocks.save).toHaveBeenCalledTimes(1))
    expect(mocks.updateIntegration).toHaveBeenCalledTimes(1)
    expect(mocks.updateIntegration.mock.invocationCallOrder[0]!).toBeLessThan(mocks.save.mock.invocationCallOrder[0]!)
    expect(mocks.save).toHaveBeenCalledWith({ planos: [expect.objectContaining({ id: 'a', ativo: false }), expect.objectContaining({ id: 'b' })], limiares, textoBotaoAssinatura: 'Assinar', version: 5 })
  })

  it('se o Geral falha ao salvar, o "Salvar" do rodapé para e os planos não são gravados', async () => {
    mocks.updateIntegration.mockRejectedValue(new Error('falhou'))
    mocks.query.mockReturnValue(settings([plan('a'), plan('b', { padrao: true })]))
    renderPage(true)
    fireEvent.click(screen.getByRole('switch', { name: 'Plano Plano a ativo' }))
    fireEvent.click(saveButton())
    await waitFor(() => expect(mocks.updateIntegration).toHaveBeenCalledTimes(1))
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(mocks.save).not.toHaveBeenCalled()
    expect(saveButton().hasAttribute('disabled')).toBe(false)
  })

  it('o card fora da página não tem botões próprios de salvar ou desfazer', () => {
    render(<PlansSettingsCard />)
    expect(screen.getByText('Plano a')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Adicionar plano' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Salvar' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Desfazer' })).toBeNull()
  })

  it('só visualizar: sem adicionar, salvar nem controles; sem permissão de ver: nada', () => {
    mocks.perms = new Set(['integrations.planos.view'])
    render(<PlansSettingsCard />)
    expect(screen.getByText('Plano a')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Adicionar plano' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Salvar' })).toBeNull()
    cleanup()
    mocks.perms = new Set()
    const { container } = render(<PlansSettingsCard />)
    expect(container.textContent).toBe('')
  })
})
