import { describe, expect, it } from 'vitest'
import { Types } from 'mongoose'
import { buildAuthContext, buildCompanyContext } from '@/lib/auth/context'
import { companyCtx, IDS, makeCompany, makeUser, vinculo } from '../../helpers/auth'

describe('contexto da empresa', () => {
  it('perfil restrito por empresa sem vínculo → null (a rota responde a 404 genérica)', () => {
    const auth = buildAuthContext(makeUser(['diretoria'], [vinculo(IDS.companyB)]))
    expect(auth.companyAccess).toBe('linked')
    expect(buildCompanyContext(auth, makeCompany(IDS.companyA))).toBeNull()
  })

  it('perfil sem restrição por empresa acessa empresa sem vínculo, sem filiais', async () => {
    const auth = buildAuthContext(makeUser(['admin'], []))
    expect(auth.companyAccess).toBe('all')
    const ctx = buildCompanyContext(auth, makeCompany())
    expect(ctx?.companyId).toBe(IDS.companyA)
    expect(ctx?.filialIds).toEqual([])
  })

  it('sem vínculo, perfil sem restrição por empresa mas com a de filial não vê dados restritos por filial', async () => {
    const user = makeUser(['gerente'], [])
    user.cargos = user.cargos!.map((role) => ({ ...role, escopos: ['filial'] }))
    const ctx = buildCompanyContext(buildAuthContext(user), makeCompany())!
    expect(await ctx.scopedFilter('funnel.view', { filial: 'filialId' })).toMatchObject({ _id: { $in: [] } })
  })

  it('restrição por empresa vence entre perfis: Administrador + Diretoria fica só com as vinculadas', () => {
    const auth = buildAuthContext(makeUser(['admin', 'diretoria'], [vinculo(IDS.companyB)]))
    expect(auth.companyAccess).toBe('linked')
    expect(buildCompanyContext(auth, makeCompany(IDS.companyA))).toBeNull()
    expect(buildCompanyContext(auth, makeCompany(IDS.companyB))).not.toBeNull()
  })

  it('perfil sem restrição mas inativo não amplia o acesso (sem cargo ativo = só vinculadas)', () => {
    const user = makeUser(['admin'], [])
    user.cargos = user.cargos!.map((role) => ({ ...role, ativo: false }))
    expect(buildAuthContext(user).companyAccess).toBe('linked')
  })

  it('o escopo empresa não filtra dados: Diretoria vinculada vê a empresa inteira', async () => {
    const filter = await companyCtx(['diretoria']).scopedFilter('funnel.view', { filial: 'filialId', carteira: 'responsavelId' })
    // ObjectId: `aggregate` não converte a string, então um `$match` com string não casaria nada.
    expect(filter.companyId).toBeInstanceOf(Types.ObjectId)
    expect(String(filter.companyId)).toBe(IDS.companyA)
    expect(filter).toEqual({ companyId: new Types.ObjectId(IDS.companyA) })
  })

  it('cargo inativo não concede permissão', () => {
    const user = makeUser(['vendedor'], [vinculo(IDS.companyA)])
    user.cargos = user.cargos!.map((role) => ({ ...role, ativo: false }))
    expect(buildAuthContext(user).can('funnel.view')).toBe(false)
  })

  it('Vendedor: filtro por empresa + filial do vínculo + carteira (próprios e sem responsável)', async () => {
    const ctx = companyCtx(['vendedor'])
    const filter = await ctx.scopedFilter('funnel.view', { filial: 'filialId', carteira: 'responsavelId' })
    expect(String(filter.companyId)).toBe(IDS.companyA)
    expect(filter.filialId).toEqual({ $in: [new Types.ObjectId(IDS.branch1)] })
    expect(filter.responsavelId).toEqual({ $in: [new Types.ObjectId(IDS.user), null] })
  })

  it('Gerente restringe só a filial; Diretoria vê a empresa inteira', async () => {
    const gerente = await companyCtx(['gerente']).scopedFilter('funnel.view', { filial: 'filialId', carteira: 'responsavelId' })
    expect(gerente).toHaveProperty('filialId')
    expect(gerente).not.toHaveProperty('responsavelId')

    const diretoria = await companyCtx(['diretoria']).scopedFilter('funnel.view', { filial: 'filialId', carteira: 'responsavelId' })
    expect(diretoria).toEqual({ companyId: new Types.ObjectId(IDS.companyA) })
  })

  it('restrição vence entre cargos: Vendedor + Diretoria continua restrito', async () => {
    const filter = await companyCtx(['diretoria', 'vendedor']).scopedFilter('funnel.view', { filial: 'filialId', carteira: 'responsavelId' })
    expect(filter).toHaveProperty('filialId')
    expect(filter).toHaveProperty('responsavelId')
  })

  it('escopo de filial restrito sem filiais vinculadas → nenhum dado, nunca global', async () => {
    const filter = await companyCtx(['vendedor'], []).scopedFilter('funnel.view', { filial: 'filialId', carteira: 'responsavelId' })
    expect(filter).toMatchObject({ companyId: new Types.ObjectId(IDS.companyA), _id: { $in: [] } })
  })

  it('sem a permissão de ver o recurso → filtro impossível', async () => {
    const filter = await companyCtx(['diretoria']).scopedFilter('funnel.assign', { filial: 'filialId' })
    expect(filter).toMatchObject({ _id: { $in: [] } })
  })
})
