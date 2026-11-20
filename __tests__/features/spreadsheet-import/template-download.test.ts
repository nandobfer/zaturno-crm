import { describe, expect, it, vi } from 'vitest'
import * as XLSX from 'xlsx'
import { NextRequest } from 'next/server'

const mocks = vi.hoisted(() => ({ requireCompany: vi.fn() }))
vi.mock('@/lib/auth/server', () => ({ requireCompany: mocks.requireCompany }))
vi.mock('@/lib/logger', () => ({ logApiError: vi.fn(), loggerFor: () => ({ info: vi.fn() }) }))
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/features/custom-fields/services/custom-field-service', () => ({
  getActiveCustomFields: async () => [
    { chave: 'potencial', rotulo: 'Potencial', tipo: 'lista', opcoes: ['Alto', 'Baixo'], obrigatorio: true, preenchidoPor: 'usuarios' },
    { chave: 'cidade_extra', rotulo: 'Cidade', tipo: 'texto', opcoes: [], obrigatorio: false, preenchidoPor: 'usuarios' },
    { chave: 'categoria', rotulo: 'Categoria do cliente', tipo: 'lista', opcoes: [], obrigatorio: false, preenchidoPor: 'fonte' },
  ],
}))

import { buildTemplateWorkbook } from '@/features/spreadsheet-import/utils/spreadsheet'
import { spreadsheetResponse } from '@/features/spreadsheet-import/server'
import { GET as clientsTemplate } from '@/app/api/[slug]/clients/import/template/route'
import { companyCtx } from '../../helpers/auth'

describe('download do modelo de planilha', () => {
  it('o modelo é um Uint8Array e vira a resposta .xlsx (regressão: ArrayBuffer quebrava o download)', async () => {
    const bytes = buildTemplateWorkbook([{ header: 'Documento', example: '11.222.333/0001-81' }])
    expect(bytes).toBeInstanceOf(Uint8Array)
    const res = spreadsheetResponse(bytes, 'modelo.xlsx')
    expect(res.headers.get('content-disposition')).toContain('modelo.xlsx')
    const sheet = XLSX.read(new Uint8Array(await res.arrayBuffer()), { type: 'array' })
    expect(XLSX.utils.sheet_to_json(sheet.Sheets[sheet.SheetNames[0]!]!, { header: 1 })[0]).toEqual(['Documento'])
  })

  it('modelo de clientes traz as colunas de e-mail, endereço e telefone fixo', async () => {
    mocks.requireCompany.mockResolvedValue(companyCtx(['admin']))
    const res = await clientsTemplate(new NextRequest('http://x/api/acme/clients/import/template'), { params: Promise.resolve({ slug: 'acme' }) })
    expect(res.status).toBe(200)
    const book = XLSX.read(new Uint8Array(await res.arrayBuffer()), { type: 'array' })
    const header = XLSX.utils.sheet_to_json<string[]>(book.Sheets[book.SheetNames[0]!]!, { header: 1 })[0]
    expect(header).toEqual(expect.arrayContaining(['E-mail', 'Logradouro e número', 'Complemento', 'Bairro', 'CEP', 'Contato telefone fixo']))
    // Campos das pessoas viram colunas (rótulo que colide com coluna fixa leva a chave); os da fonte, não.
    expect(header!.slice(-2)).toEqual(['Potencial', 'Cidade (cidade_extra)'])
    expect(header).not.toContain('Categoria do cliente')
  })
})
