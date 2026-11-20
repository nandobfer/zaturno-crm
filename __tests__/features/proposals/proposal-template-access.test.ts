import { describe, expect, it } from 'vitest'
import { canEditTemplate, templateReadFilter, templateScope } from '@/features/proposals/services/proposal-template-access'
import { companyCtx, IDS } from '../../helpers/auth'

describe('modelos de proposta: escopo por filial (Configurações › Vendas)', () => {
  it('Gerente (responsável da filial) edita só os modelos das suas filiais; "Todas as filiais" fica só para leitura', async () => {
    const ctx = companyCtx(['gerente'], [IDS.branch1])
    const scope = await templateScope(ctx)
    expect(canEditTemplate(ctx, scope, IDS.branch1)).toBe(true)
    expect(canEditTemplate(ctx, scope, IDS.branch2)).toBe(false)
    expect(canEditTemplate(ctx, scope, null)).toBe(false)
    expect(templateReadFilter(ctx, scope)).toEqual({ companyId: IDS.companyA, $or: [{ filialId: null }, { filialId: { $in: [IDS.branch1] } }] })
  })

  it('Administrador (escopo global) edita todos, inclusive os de todas as filiais', async () => {
    const ctx = companyCtx(['admin'])
    const scope = await templateScope(ctx)
    expect(canEditTemplate(ctx, scope, null)).toBe(true)
    expect(canEditTemplate(ctx, scope, IDS.branch2)).toBe(true)
    expect(templateReadFilter(ctx, scope)).toEqual({ companyId: IDS.companyA })
  })

  it('Diretoria vê os modelos mas não edita; Vendedor não acessa a aba', async () => {
    const diretoria = companyCtx(['diretoria'])
    const scope = await templateScope(diretoria)
    expect(scope.allowed).toBe(true)
    expect(canEditTemplate(diretoria, scope, null)).toBe(false)
    const vendedor = companyCtx(['vendedor'])
    const vendedorScope = await templateScope(vendedor)
    expect(vendedorScope.allowed).toBe(false)
    expect(templateReadFilter(vendedor, vendedorScope)).toMatchObject({ companyId: IDS.companyA, _id: { $in: [] } })
  })
})
