/**
 * @vitest-environment happy-dom
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { useForm, useWatch } from 'react-hook-form'
import { framerMotionMock } from '../../helpers/framer-motion'
import { DEFAULT_ASSISTANT_FEATURE, type AssistantFeatureSettings } from '@/features/ai/schemas'
import { filterAssistantToolTree, buildAssistantToolTree, type AssistantToolMetaDto } from '@/features/assistant/tool-tree'

/** Busca na lista de ferramentas do assistente (ZC-28): filtra por nome, descrição e grupo; vazio com "Limpar busca"; na URL. */

const TOOLS: AssistantToolMetaDto[] = [
  { name: 'clientes_listar', title: 'Listar clientes', description: 'Clientes da empresa', group: 'clientes', risk: 'read', permissions: ['clients.view'] },
  { name: 'produtos_excluir', title: 'Excluir produto', description: 'Remove o produto', group: 'produtos', risk: 'destructive', permissions: ['products.edit'] },
  { name: 'configuracoes_whatsapp_numero_salvar', title: 'Cadastrar ou trocar o número do WhatsApp', description: 'Número e credenciais da Meta', group: 'configuracoes', risk: 'destructive', permissions: ['settings.whatsapp.edit'] },
  { name: 'agente_vendedor_config_salvar', title: 'Salvar configuração do Agente Vendedor', description: 'Seções do agente', group: 'configuracoes', risk: 'write', permissions: ['sales_agent.configure'] },
  { name: 'ferramentas_buscar', title: 'Procurar ferramentas', description: 'Busca sob demanda', group: 'ferramentas', risk: 'read', permissions: [] },
  { name: 'ferramentas_carregar', title: 'Carregar ferramentas', description: 'Carga sob demanda', group: 'ferramentas', risk: 'read', permissions: [] },
]

vi.mock('framer-motion', () => framerMotionMock())
vi.mock('@/lib/api', () => ({
  api: { get: vi.fn(async () => ({ data: { data: TOOLS } })) },
  apiErrorCode: () => null,
  apiErrorMessage: () => 'erro',
  unwrapApi: (data: { data: unknown }) => data.data,
}))

import { AssistantToolsSection } from '@/features/assistant/components/settings/AssistantToolsSection'

function Harness() {
  const form = useForm<AssistantFeatureSettings>({ defaultValues: DEFAULT_ASSISTANT_FEATURE })
  const disabled = useWatch({ control: form.control, name: 'disabledTools' })
  return (
    <>
      <AssistantToolsSection form={form} readOnly={false} />
      <output data-testid="disabled-tools">{[...disabled].sort().join(',')}</output>
    </>
  )
}

function renderSection() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <Harness />
    </QueryClientProvider>,
  )
}

beforeEach(() => window.history.replaceState(null, '', '/administracao/integracoes/ia?aba=assistente&secao=ferramentas'))
afterEach(cleanup)

describe('busca da lista de ferramentas (ZC-28)', () => {
  it('filtra pelo nome e abre os grupos encontrados, com a contagem de encontradas', async () => {
    renderSection()
    const search = (await screen.findByRole('searchbox')) as HTMLInputElement
    expect(screen.queryByText('Listar clientes')).toBeNull() // fechado sem busca
    fireEvent.change(search, { target: { value: 'whatsapp' } })
    expect(screen.getByText('Cadastrar ou trocar o número do WhatsApp')).toBeTruthy()
    expect(screen.queryByText('Excluir produto')).toBeNull()
    expect(screen.getByText('1 encontrada')).toBeTruthy()
    expect(new URL(window.location.href).searchParams.get('ferramenta')).toBe('whatsapp')
    expect(new URL(window.location.href).searchParams.get('secao')).toBe('ferramentas')
  })

  it('sem resultado mostra o vazio; "Limpar busca" restaura a lista e tira o filtro da URL', async () => {
    renderSection()
    fireEvent.change(await screen.findByRole('searchbox'), { target: { value: 'zzzzqqq' } })
    expect(screen.getByText('Nenhuma ferramenta encontrada')).toBeTruthy()
    fireEvent.click(screen.getAllByRole('button', { name: 'Limpar busca' }).at(-1)!)
    expect(screen.queryByText('Nenhuma ferramenta encontrada')).toBeNull()
    expect(screen.getByText('Clientes')).toBeTruthy()
    expect(new URL(window.location.href).searchParams.has('ferramenta')).toBe(false)
  })

  it('abre já filtrada pela URL (?ferramenta=)', async () => {
    window.history.replaceState(null, '', '/administracao/integracoes/ia?ferramenta=agente%20vendedor')
    renderSection()
    expect(await screen.findByText('Salvar configuração do Agente Vendedor')).toBeTruthy()
    expect(((await screen.findByRole('searchbox')) as HTMLInputElement).value).toBe('agente vendedor')
  })

  it('com busca ativa, "Ligar todas" do grupo vale para o grupo inteiro (não só as encontradas)', async () => {
    renderSection()
    fireEvent.change(await screen.findByRole('searchbox'), { target: { value: 'whatsapp' } })
    expect(screen.queryByText('Salvar configuração do Agente Vendedor')).toBeNull()
    fireEvent.click(screen.getByRole('switch', { name: 'Ligar todas de Configurações' }))
    expect(screen.getByTestId('disabled-tools').textContent).toBe('agente_vendedor_config_salvar,configuracoes_whatsapp_numero_salvar')
  })

  it('ZC-88: as meta-ferramentas ficam sempre ligadas: interruptor travado e o "ligar todas" não as desliga', async () => {
    renderSection()
    fireEvent.change(await screen.findByRole('searchbox'), { target: { value: 'Procurar ferramentas' } })
    const own = screen.getByRole('switch', { name: 'Ligar Procurar ferramentas' })
    expect(own.getAttribute('aria-checked')).toBe('true')
    expect(own.hasAttribute('disabled') || own.getAttribute('aria-disabled') === 'true' || own.getAttribute('data-disabled') !== null).toBe(true)
    // Pedir confirmação também fica travado (desligado).
    const confirm = screen.getByRole('switch', { name: 'Pede confirmação: Procurar ferramentas' })
    expect(confirm.getAttribute('aria-checked')).toBe('false')
    expect(confirm.hasAttribute('disabled') || confirm.getAttribute('aria-disabled') === 'true' || confirm.getAttribute('data-disabled') !== null).toBe(true)
    fireEvent.click(screen.getByRole('switch', { name: 'Ligar todas de Descoberta de ferramentas' }))
    expect(screen.getByTestId('disabled-tools').textContent).toBe('')
  })

  it('o filtro procura também na descrição e no rótulo do grupo, preservando a ordem', () => {
    const tree = buildAssistantToolTree(TOOLS)
    expect(filterAssistantToolTree(tree, 'credenciais').flatMap((node) => node.tools.map((tool) => tool.name))).toEqual(['configuracoes_whatsapp_numero_salvar'])
    expect(filterAssistantToolTree(tree, 'Produtos').map((node) => node.group)).toContain('produtos')
    expect(filterAssistantToolTree(tree, '  ')).toHaveLength(tree.length)
  })
})
