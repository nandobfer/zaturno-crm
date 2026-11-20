import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ defs: vi.fn() }))
vi.mock('@/features/custom-fields/services/custom-field-service', () => ({ getActiveCustomFields: mocks.defs }))

import { prepareCustomFieldValues } from '@/features/custom-fields/services/custom-field-values'

const COMPANY = 'aaaaaaaaaaaaaaaaaaaaaaaa'
const field = (chave: string, extra: Record<string, unknown>) => ({ chave, rotulo: chave, tipo: 'texto', opcoes: [], obrigatorio: false, preenchidoPor: 'usuarios', ...extra })

beforeEach(() => {
  vi.clearAllMocks()
  mocks.defs.mockResolvedValue([
    field('categoria', { rotulo: 'Categoria', tipo: 'lista', opcoes: ['Agro', 'Transportadora'], preenchidoPor: 'fonte' }),
    field('potencial', { rotulo: 'Potencial', obrigatorio: true }),
    field('veiculos', { tipo: 'numero' }),
  ])
})

describe('valores dos campos na tela (cadastro e edição)', () => {
  it('grava só o que mudou, em campos.{chave}, com antes/depois para a auditoria', async () => {
    const result = await prepareCustomFieldValues({ companyId: COMPANY, entidade: 'clientes', current: { veiculos: 3, potencial: 'Alto' }, input: { veiculos: '12', potencial: 'Alto' }, lockedSource: null })
    expect(result).toEqual({ set: { 'campos.veiculos': 12 }, antes: { veiculos: 3 }, depois: { veiculos: 12 } })
    expect(mocks.defs).toHaveBeenCalledWith(COMPANY, 'clientes')
  })

  it('cliente que veio da fonte: campo "da fonte" travado (409); cadastrado à mão, editável', async () => {
    const input = { categoria: 'agro' }
    await expect(prepareCustomFieldValues({ companyId: COMPANY, entidade: 'clientes', current: { categoria: 'Transportadora' }, input, lockedSource: 'ERP' })).rejects.toMatchObject({ status: 409, code: 'SOURCE_MANAGED', message: 'Cliente do ERP: Categoria é atualizado pela fonte' })
    // Reenviar o mesmo valor não conta como mudança.
    expect((await prepareCustomFieldValues({ companyId: COMPANY, entidade: 'clientes', current: { categoria: 'Agro' }, input, lockedSource: 'ERP' })).set).toEqual({})
    expect((await prepareCustomFieldValues({ companyId: COMPANY, entidade: 'clientes', current: {}, input, lockedSource: null })).set).toEqual({ 'campos.categoria': 'Agro' })
  })

  it('chave desconhecida ou limpar obrigatório das pessoas → 422 com a mensagem do campo', async () => {
    await expect(prepareCustomFieldValues({ companyId: COMPANY, entidade: 'clientes', current: {}, input: { segmento: 'x' }, lockedSource: null })).rejects.toMatchObject({ status: 422, code: 'CUSTOM_FIELDS_INVALID', details: { campos: { segmento: 'Campo desconhecido: segmento' } } })
    await expect(prepareCustomFieldValues({ companyId: COMPANY, entidade: 'clientes', current: { potencial: 'Alto' }, input: { potencial: '' }, lockedSource: null })).rejects.toMatchObject({ status: 422, message: 'Preencha Potencial' })
  })
})
