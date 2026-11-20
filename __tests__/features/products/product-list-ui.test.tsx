/** @vitest-environment happy-dom */

import type { ReactNode } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react'
import { useForm } from 'react-hook-form'
import { framerMotionMock } from '../../helpers/framer-motion'
import type { CustomFieldDto } from '@/features/custom-fields/types'
import type { ProductDto } from '@/features/products/types'

vi.mock('framer-motion', () => framerMotionMock())
vi.mock('next/navigation', () => ({ useParams: () => ({ slug: 'acme' }), useRouter: () => ({ push: vi.fn() }) }))
const products = vi.hoisted(() => ({ state: { data: undefined as unknown, isLoading: true, isError: false } }))
vi.mock('@/features/products/hooks/useProducts', async (original) => ({ ...(await original<object>()), useProducts: () => ({ ...products.state, refetch: vi.fn() }) }))
vi.mock('@/features/products/hooks/useCatalogRealtime', () => ({ useCatalogRealtime: () => undefined }))
vi.mock('@/features/stock/hooks/useStockRealtime', () => ({ useStockRealtime: () => undefined }))
vi.mock('@/features/custom-fields/hooks/useCustomFields', () => ({ useActiveCustomFields: () => ({ data: [], isPending: false }) }))
vi.mock('@/features/users/hooks/usePermissions', () => ({ usePermissions: () => ({ can: () => true }) }))
vi.mock('@/features/products/components/list/ProductImportMenu', () => ({ ProductImportMenu: () => null }))
vi.mock('next/link', () => ({ default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => <a href={href} {...rest}>{children}</a> }))

import { ProductTable } from '@/features/products/components/list/ProductTable'
import { DEFAULT_PRODUCT_FILTERS, ProductFilters } from '@/features/products/components/list/ProductFilters'
import { UfPricePicker } from '@/features/products/components/list/UfPricePicker'
import { useProductView } from '@/features/products/hooks/useProductView'
import { UsageFields } from '@/features/custom-fields/components/settings/UsageFields'
import { ProductsView } from '@/features/products/components/ProductsView'

const product = (over: Partial<ProductDto>): ProductDto =>
  ({
    id: 'p1',
    sku: '132621',
    nome: 'AGILIS 3',
    categoria: 'Pneus',
    unidade: 'un',
    preco: 1500,
    precoUf: { uf: 'PR', valor: 1595, propria: true, proximo: null },
    origem: { tipo: 'manual', em: null },
    campos: { aro: 16 },
    imagemUrl: null,
    ativo: true,
    ofertas: 0,
    ofertaVigente: null,
    ...over,
  }) as ProductDto
const ARO = { chave: 'aro', rotulo: 'Aro', tipo: 'numero', usos: { lista: true, filtro: true } } as unknown as CustomFieldDto

afterEach(() => {
  cleanup()
  window.localStorage.clear()
})

describe('visão Lista dos produtos', () => {
  it('colunas com o campo marcado, o preço da UF (próprio ou de Todas as UFs), o selo do agendado, origem e situação', () => {
    render(
      <ProductTable
        uf="PR"
        fieldColumns={[ARO]}
        items={[
          product({}),
          product({ id: 'p2', sku: '230527', ativo: false, campos: {}, precoUf: { uf: 'PR', valor: 1400, propria: false, proximo: { vigenteDesde: '2026-11-01', valor: 1445 } } }),
          product({ id: 'p3', sku: '999', precoUf: { uf: 'PR', valor: null, propria: false, proximo: null } }),
        ]}
      />,
    )
    expect(screen.getByText('Preço PR')).toBeTruthy()
    expect(screen.getByText('Aro')).toBeTruthy()
    const rows = screen.getAllByRole('link')
    expect(rows[0]!.getAttribute('href')).toBe('/acme/produtos/p1')
    expect(rows[0]!.textContent).toMatch(/16.*R\$\s1\.595,00.*Manual.*Ativo/)
    expect(rows[0]!.textContent).not.toContain('vale Todas as UFs')
    expect(rows[1]!.textContent).toContain('PR · vale Todas as UFs')
    expect(rows[1]!.textContent).toContain('Novo preço em 01/11')
    expect(rows[1]!.textContent).toContain('Inativo')
    expect(rows[2]!.textContent).toContain('Sem preço')
  })

  it('regressão #153: a coluna Disponível mostra o "Atualizado em" ao lado do saldo', () => {
    const estoque = { filialId: 'b1', disponivel: 7, reservado: null, emTransito: null, previsaoChegada: null, estoqueMinimo: null, atualizadoEm: '2026-10-23T12:00:00.000Z', situacao: 'disponivel' as const, desatualizado: true }
    render(<ProductTable uf="*" fieldColumns={[]} stockBranchName="Cascavel" items={[product({ estoque })]} />)
    const dot = screen.getByTestId('stock-updated-dot')
    expect(dot.textContent).toMatch(/Atualizado em 23\/10\/2026/)
    expect(dot.getAttribute('data-stale')).toBe('true')
    expect(screen.getByRole('link').textContent).toContain('Atualizado em 23/10/2026')
  })
})

describe('preço da UF, ordenação e Cards/Lista no cartão de filtros', () => {
  it('troca a visão pelo "Exibir" e lembra a escolha no navegador; ordena pelo "Ordenar"', () => {
    const { result } = renderHook(() => useProductView())
    expect(result.current[0]).toBe('cards')
    const onView = vi.fn((view: 'cards' | 'lista') => result.current[1](view))
    const onChange = vi.fn()
    render(<ProductFilters values={DEFAULT_PRODUCT_FILTERS} onChange={onChange} onClear={vi.fn()} total={3} categorias={[]} ufsComPreco={['PR']} view="cards" onViewChange={onView} />)
    expect(screen.getByText('Preço da UF')).toBeTruthy()
    expect(screen.queryByRole('radio', { name: 'SKU' })).toBeNull()
    act(() => fireEvent.click(screen.getByRole('radio', { name: 'Lista' })))
    expect(onView).toHaveBeenCalledWith('lista')
    expect(result.current[0]).toBe('lista')
    expect(window.localStorage.getItem('crm:produtos:visao')).toBe('lista')
    act(() => fireEvent.click(screen.getByRole('radio', { name: 'Maior preço' })))
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ ordem: 'preco_desc' }))
  })

  it('com os campos personalizados ligados, Ordenar e Exibir ficam na linha própria do fim com todas as opções (GO-DEV-795)', () => {
    const field = (chave: string, rotulo: string, tipo: string, opcoes: string[] = []) => ({ id: chave, chave, rotulo, tipo, opcoes }) as unknown as CustomFieldDto
    const fieldFilters = [field('pneus', 'Pneus', 'texto'), field('linha', 'Linha', 'lista', ['Carga']), field('aplicacao', 'Aplicação', 'lista', ['Rodoviária']), field('eixo', 'Posição de eixo', 'lista', ['Tração']), field('medida', 'Medida', 'texto')]
    render(<ProductFilters values={DEFAULT_PRODUCT_FILTERS} onChange={vi.fn()} onClear={vi.fn()} total={3} categorias={[]} ufsComPreco={[]} fieldFilters={fieldFilters} view="cards" onViewChange={vi.fn()} />)
    const display = screen.getByTestId('list-display-controls')
    expect(screen.getByText('Medida').compareDocumentPosition(display) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    for (const name of ['Vazio', 'Nome', 'Menor preço', 'Maior preço', 'Recentes', 'Cards', 'Lista']) expect(screen.getAllByRole('radio', { name }).length).toBeGreaterThan(0)
    expect(display.contains(screen.getByRole('radio', { name: 'Recentes' }))).toBe(true)
    expect(display.contains(screen.getByRole('radio', { name: 'Cards' }))).toBe(true)
  })

  it('Preço da UF com busca: "pr" acha o Paraná, "parana" também; a UF com preço próprio vem marcada', () => {
    const onChange = vi.fn()
    render(<UfPricePicker value="*" ufsComPreco={['SC']} onChange={onChange} />)
    act(() => fireEvent.click(screen.getByRole('button', { name: 'Preço da UF' })))
    expect(screen.getByText('com preço próprio')).toBeTruthy()
    const search = screen.getByLabelText('Buscar UF')
    act(() => fireEvent.change(search, { target: { value: 'parana' } }))
    expect(screen.getByText('PR · Paraná')).toBeTruthy()
    act(() => fireEvent.change(search, { target: { value: 'pr' } }))
    act(() => fireEvent.click(screen.getByText('PR · Paraná')))
    expect(onChange).toHaveBeenCalledWith('PR')
  })
})

describe('modo Lista no padrão das tabelas de cadastro', () => {
  it('carrega com o esqueleto de tabela e mostra o vazio dentro do cartão', () => {
    window.localStorage.setItem('crm:produtos:visao', 'lista')
    products.state = { data: undefined, isLoading: true, isError: false }
    const { container, rerender } = render(<ProductsView />)
    expect(container.querySelector('table')).toBeTruthy()
    products.state = { data: { items: [], total: 0, categorias: [], ufs: [] }, isLoading: false, isError: false }
    rerender(<ProductsView />)
    expect(screen.getByText('Nenhum produto cadastrado')).toBeTruthy()
    expect(container.querySelector('table')).toBeNull()
  })
})

describe('"Onde usar" dos campos', () => {
  it('no produto, fala da lista de produtos', () => {
    function Harness() {
      const form = useForm({ defaultValues: { usos: { lista: false, filtro: true } } })
      return <UsageFields form={form as never} subject="produtos" />
    }
    render(<Harness />)
    expect(screen.getByText('Coluna na lista de produtos')).toBeTruthy()
    expect(screen.getByText('Filtro na lista de produtos')).toBeTruthy()
  })
})
