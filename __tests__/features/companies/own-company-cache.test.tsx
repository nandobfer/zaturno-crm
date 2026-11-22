/** @vitest-environment happy-dom */

import React from 'react'
import { act, render, renderHook } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), patch: vi.fn(), onImportSuccess: null as null | (() => void), workflowOptions: null as null | { baseUrl: string } }))
vi.mock('@/lib/api', () => ({
  default: { get: mocks.get, post: mocks.post, patch: mocks.patch },
  api: { get: mocks.get, post: mocks.post, patch: mocks.patch },
  apiErrorMessage: (_error: unknown, fallback: string) => fallback,
}))
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))
vi.mock('@/features/spreadsheet-import/hooks/useSpreadsheetImportWorkflow', () => ({
  useSpreadsheetImportWorkflow: (options: { baseUrl: string; onImportSuccess: () => void }) => {
    mocks.onImportSuccess = options.onImportSuccess
    mocks.workflowOptions = options
    return { open: vi.fn(), handleDownloadTemplate: vi.fn(), isImporting: false, getInputProps: () => ({}), previewOpen: false, setPreviewOpen: vi.fn(), importData: null, handleConfirmImport: vi.fn() }
  },
}))
vi.mock('@/features/spreadsheet-import/components/ImportMenu', () => ({ ImportMenu: () => null }))
vi.mock('@/features/spreadsheet-import/components/SpreadsheetImportPreviewDialog', () => ({ SpreadsheetImportPreviewDialog: () => null }))

import { companyKeys, ownCompanyTarget, useOwnBranchUsage, useSaveBranch, useSaveOwnCompany, useSaveRegion } from '@/features/companies/hooks/useCompanies'
import { companyDirectoryKeys } from '@/features/companies/hooks/useCompanyDirectory'
import { companyPlanKeys } from '@/features/company-plan/hooks/company-plan-keys'
import { BranchImportControls } from '@/features/companies/components/BranchImportControls'

const wrapper = (queryClient: QueryClient) =>
  function Wrapper({ children }: { children: React.ReactNode }) {
    return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  }

/** Cache dos seletores do CRM (Clientes, Funil…) e do indicador do plano, já carregado. */
function seededClient() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  queryClient.setQueryData(companyDirectoryKeys.branches('orbita', 'clients'), [{ id: 'b1' }])
  queryClient.setQueryData(companyDirectoryKeys.branchSummary('orbita'), false)
  queryClient.setQueryData(companyPlanKeys.branchUsage('orbita'), { item: { usado: 0 } })
  return queryClient
}
const invalidated = (queryClient: QueryClient, key: readonly unknown[]) => queryClient.getQueryState(key)?.isInvalidated

const target = ownCompanyTarget('orbita')

beforeEach(() => {
  vi.clearAllMocks()
  mocks.post.mockResolvedValue({ data: { success: true, data: { id: 'x' } } })
  mocks.patch.mockResolvedValue({ data: { success: true, data: { id: 'x' } } })
})

describe('Cadastros › Empresa: cache depois de gravar filial, regional ou importação (ZC-17)', () => {
  it('criar filial pela rota da empresa invalida os filtros/seletores de filiais, o "possui filiais" e o indicador do plano', async () => {
    const queryClient = seededClient()
    const { result } = renderHook(() => useSaveBranch(target), { wrapper: wrapper(queryClient) })
    await act(() => result.current.mutateAsync({ id: null, input: { codigo: 'F1' } }))
    expect(mocks.post).toHaveBeenCalledWith('/orbita/company/branches', { codigo: 'F1' })
    expect(invalidated(queryClient, companyDirectoryKeys.branches('orbita', 'clients'))).toBe(true)
    expect(invalidated(queryClient, companyDirectoryKeys.branchSummary('orbita'))).toBe(true)
    expect(invalidated(queryClient, companyPlanKeys.branchUsage('orbita'))).toBe(true)
  })

  it('editar regional invalida os seletores de filiais (o nome da regional aparece neles)', async () => {
    const queryClient = seededClient()
    const { result } = renderHook(() => useSaveRegion(target), { wrapper: wrapper(queryClient) })
    await act(() => result.current.mutateAsync({ id: 'r1', input: { nome: 'Sul' } }))
    expect(mocks.patch).toHaveBeenCalledWith('/orbita/company/regions/r1', { nome: 'Sul' })
    expect(invalidated(queryClient, companyDirectoryKeys.branches('orbita', 'clients'))).toBe(true)
  })

  it('importar planilha pela empresa usa /{slug}/company e invalida seletores e indicador', () => {
    const queryClient = seededClient()
    render(<BranchImportControls target={target} />, { wrapper: wrapper(queryClient) })
    expect(mocks.workflowOptions?.baseUrl).toBe('/orbita/company/branches/import')
    act(() => mocks.onImportSuccess?.())
    expect(invalidated(queryClient, companyDirectoryKeys.branchSummary('orbita'))).toBe(true)
    expect(invalidated(queryClient, companyPlanKeys.branchUsage('orbita'))).toBe(true)
  })
})

describe('trocar o identificador (ZC-17)', () => {
  it('o cadastro do endereço antigo continua em cache até a tela navegar (sem refazer GET no slug velho)', async () => {
    const queryClient = seededClient()
    queryClient.setQueryData(companyKeys.own('orbita'), { id: 'c1', slug: 'orbita' })
    mocks.patch.mockResolvedValue({ data: { success: true, data: { id: 'c1', slug: 'orbita-nova' } } })
    const { result } = renderHook(() => useSaveOwnCompany('orbita'), { wrapper: wrapper(queryClient) })
    await act(() => result.current.mutateAsync({ slug: 'orbita-nova' }))
    expect(queryClient.getQueryData(companyKeys.own('orbita'))).toEqual({ id: 'c1', slug: 'orbita' })
    expect(queryClient.getQueryData(companyKeys.own('orbita-nova'))).toEqual({ id: 'c1', slug: 'orbita-nova' })
    expect(mocks.get).not.toHaveBeenCalled()
  })
})

describe('indicador de filiais (ZC-17)', () => {
  it('lê o uso pela rota da empresa', async () => {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    mocks.get.mockResolvedValue({ data: { success: true, data: { item: { feature: 'filiais', usado: 2, limite: 3 }, limiares: { alerta: 80, critico: 95 } } } })
    const { result } = renderHook(() => useOwnBranchUsage('orbita'), { wrapper: wrapper(queryClient) })
    await vi.waitFor(() => expect(result.current.data?.item.usado).toBe(2))
    expect(mocks.get).toHaveBeenCalledWith('/orbita/company/branches/usage')
  })
})
