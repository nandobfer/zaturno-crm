/** @vitest-environment happy-dom */

import React from 'react'
import * as XLSX from 'xlsx'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, render, renderHook, screen } from '@testing-library/react'
import { framerMotionMock } from '../../helpers/framer-motion'

const mocks = vi.hoisted(() => ({
  post: vi.fn(),
  get: vi.fn(),
  onDrop: null as null | ((files: File[]) => Promise<void>),
  toast: Object.assign(vi.fn(), {
    loading: vi.fn(() => 'toast-1'),
    error: vi.fn(),
    success: vi.fn(),
    warning: vi.fn(),
    info: vi.fn(),
    dismiss: vi.fn(),
  }),
}))

vi.mock('framer-motion', () => framerMotionMock())
vi.mock('sonner', () => ({ toast: mocks.toast }))
vi.mock('@/lib/api', () => ({
  api: { post: mocks.post, get: mocks.get },
  apiErrorMessage: (_: unknown, fallback: string) => fallback,
}))
vi.mock('react-dropzone', () => ({
  useDropzone: (options: { onDrop: (files: File[]) => Promise<void> }) => {
    mocks.onDrop = options.onDrop
    return { getRootProps: () => ({}), getInputProps: () => ({}), isDragActive: false }
  },
}))

import { useSpreadsheetImportWorkflow } from '@/features/spreadsheet-import/hooks/useSpreadsheetImportWorkflow'
import { SpreadsheetImportPreviewDialog } from '@/features/spreadsheet-import/components/SpreadsheetImportPreviewDialog'
import { parseSpreadsheetFile, SpreadsheetLimitError } from '@/features/spreadsheet-import/utils/spreadsheet'
import { isValidImportRow, MAX_IMPORT_ROWS, type ValidatedImportRow } from '@/features/spreadsheet-import/types'

/** Arquivo em memória (sem depender de `File.arrayBuffer` do jsdom). */
function fakeFile(rows: Array<Record<string, unknown>>, name = 'clientes.xlsx'): File {
  const workbook = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(rows), 'Dados')
  const bytes = XLSX.write(workbook, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer
  return { name, arrayBuffer: async () => bytes } as unknown as File
}

const validated: ValidatedImportRow[] = [
  { linha: 2, status: 'nova', dados: { documento: '11222333000181' } },
  { linha: 3, status: 'erro', motivo: 'Documento inválido', dados: { documento: '123' } },
  { linha: 4, status: 'atualizacao', dados: { documento: '11444777000161' } },
]

beforeEach(() => {
  vi.clearAllMocks()
  mocks.onDrop = null
})
afterEach(() => cleanup())

describe('parseSpreadsheetFile', () => {
  it('normaliza cabeçalhos (sem acento, snake_case) e ignora linhas vazias', async () => {
    const rows = await parseSpreadsheetFile(fakeFile([{ 'Razão Social': 'Acme', Documento: '11222333000181' }]))
    expect(rows).toEqual([{ razao_social: 'Acme', documento: '11222333000181' }])
  })

  it(`recusa planilha com mais de ${MAX_IMPORT_ROWS} linhas`, async () => {
    const many = Array.from({ length: MAX_IMPORT_ROWS + 1 }, (_, i) => ({ documento: String(i) }))
    await expect(parseSpreadsheetFile(fakeFile(many))).rejects.toBeInstanceOf(SpreadsheetLimitError)
  })
})

describe('useSpreadsheetImportWorkflow', () => {
  const options = { baseUrl: '/acme/clients/import', templateFilename: 'modelo.xlsx', entityLabel: 'clientes' }

  it('envia as linhas ao validate do servidor e abre a prévia com a classificação', async () => {
    mocks.post.mockResolvedValueOnce({ data: { success: true, data: { rows: validated } } })
    const { result } = renderHook(() => useSpreadsheetImportWorkflow(options))

    await act(() => mocks.onDrop!([fakeFile([{ documento: 'a' }, { documento: 'b' }, { documento: 'c' }])]))

    expect(mocks.post).toHaveBeenCalledWith('/acme/clients/import/validate', {
      arquivoNome: 'clientes.xlsx',
      rows: [{ documento: 'a' }, { documento: 'b' }, { documento: 'c' }],
    })
    expect(result.current.previewOpen).toBe(true)
    expect(result.current.importData).toEqual(validated)
  })

  it('confirmação envia só as linhas válidas (nova e atualização)', async () => {
    const onImportSuccess = vi.fn()
    mocks.post
      .mockResolvedValueOnce({ data: { success: true, data: { rows: validated } } })
      .mockResolvedValueOnce({ data: { success: true, data: { criadas: 1, atualizadas: 1, recusadas: 0 } } })
    const { result } = renderHook(() => useSpreadsheetImportWorkflow({ ...options, onImportSuccess }))

    await act(() => mocks.onDrop!([fakeFile([{ documento: 'a' }, { documento: 'b' }, { documento: 'c' }])]))
    await act(() => result.current.handleConfirmImport())

    expect(mocks.post).toHaveBeenLastCalledWith('/acme/clients/import', {
      arquivoNome: 'clientes.xlsx',
      rows: [{ documento: 'a' }, { documento: 'c' }],
    })
    expect(onImportSuccess).toHaveBeenCalledWith({ criadas: 1, atualizadas: 1, recusadas: 0 })
    expect(result.current.previewOpen).toBe(false)
  })

  it('resendRow: a importação de ofertas reenvia também as linhas sem alteração (#256)', async () => {
    const rows: ValidatedImportRow[] = [
      { linha: 2, status: 'sem_alteracao', dados: { sku: 'A' } },
      { linha: 3, status: 'erro', motivo: 'Produto não cadastrado', dados: { sku: 'B' } },
      { linha: 4, status: 'nova', dados: { sku: 'C' } },
    ]
    mocks.post
      .mockResolvedValueOnce({ data: { success: true, data: { rows } } })
      .mockResolvedValueOnce({ data: { success: true, data: { criadas: 1, atualizadas: 0, recusadas: 0 } } })
    const { result } = renderHook(() => useSpreadsheetImportWorkflow({ ...options, resendRow: (row) => row.status !== 'erro' }))

    await act(() => mocks.onDrop!([fakeFile([{ sku: 'A' }, { sku: 'B' }, { sku: 'C' }])]))
    await act(() => result.current.handleConfirmImport())

    expect(mocks.post).toHaveBeenLastCalledWith('/acme/clients/import', { arquivoNome: 'clientes.xlsx', rows: [{ sku: 'A' }, { sku: 'C' }] })
  })

  it('resendRow: só linhas sem alteração não confirmam nada (não há mudança para gravar)', async () => {
    const rows: ValidatedImportRow[] = [{ linha: 2, status: 'sem_alteracao', dados: { sku: 'A' } }]
    mocks.post.mockResolvedValueOnce({ data: { success: true, data: { rows } } })
    const { result } = renderHook(() => useSpreadsheetImportWorkflow({ ...options, resendRow: (row) => row.status !== 'erro' }))

    await act(() => mocks.onDrop!([fakeFile([{ sku: 'A' }])]))
    await act(() => result.current.handleConfirmImport())

    expect(mocks.post).toHaveBeenCalledTimes(1)
  })

  it('planilha acima do limite é recusada sem chamar o servidor', async () => {
    renderHook(() => useSpreadsheetImportWorkflow(options))
    const many = Array.from({ length: MAX_IMPORT_ROWS + 1 }, (_, i) => ({ documento: String(i) }))

    await act(() => mocks.onDrop!([fakeFile(many)]))

    expect(mocks.post).not.toHaveBeenCalled()
    expect(mocks.toast.error).toHaveBeenCalledWith(expect.stringContaining('excede o limite'), { id: 'toast-1' })
  })
})

describe('SpreadsheetImportPreviewDialog', () => {
  it('mostra status e motivo por linha e o total de válidas no botão', () => {
    render(
      <SpreadsheetImportPreviewDialog
        open
        onOpenChange={vi.fn()}
        data={validated}
        onConfirm={vi.fn()}
        isImporting={false}
        columns={[{ key: 'doc', header: 'Documento', render: (item) => String(item.documento) }]}
      />,
    )
    expect(screen.getByText('Documento inválido')).toBeTruthy()
    expect(screen.getByText('Atualização')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Confirmar (2 linhas)' })).toBeTruthy()
    expect(document.querySelectorAll('tr[data-status="erro"]').length).toBe(1)
  })

  it('linha sem alteração: aparece com o contador próprio e fica fora da confirmação', () => {
    const rows: ValidatedImportRow[] = [...validated, { linha: 5, status: 'sem_alteracao', dados: { documento: 'x' } }]
    render(
      <SpreadsheetImportPreviewDialog
        open
        onOpenChange={vi.fn()}
        data={rows}
        onConfirm={vi.fn()}
        isImporting={false}
        columns={[{ key: 'doc', header: 'Documento', render: (item) => String(item.documento) }]}
      />,
    )
    expect(screen.getByText('Sem alteração:')).toBeTruthy()
    expect(screen.getByText('Igual ao cadastro, não é gravada')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Confirmar (2 linhas)' })).toBeTruthy()
    expect(rows.filter(isValidImportRow).map((row) => row.linha)).toEqual([2, 4])
  })
})
