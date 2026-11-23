import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/db/models/Role', async () => ({ Role: (await import('../../helpers/company-roles-env')).env.Role }))
vi.mock('@/lib/db/models/Company', async () => ({ Company: (await import('../../helpers/company-roles-env')).env.Company }))
vi.mock('@/lib/db/models/User', async () => ({ User: (await import('../../helpers/company-roles-env')).env.User }))
vi.mock('@/lib/db/models/RoleHierarchy', async () => ({ comPosicao: (await import('../../helpers/company-roles-env')).comPosicao }))
vi.mock('@/lib/audit/record', async () => ({ recordAudit: (await import('../../helpers/company-roles-env')).env.recordAudit }))
vi.mock('@/lib/pusher/channels', async () => ({ publishCompanyEvent: (await import('../../helpers/company-roles-env')).env.publish }))
vi.mock('@/features/users/services/account-admin', async () => (await import('../../helpers/company-roles-env')).accountAdminMock())
vi.mock('@/features/users/services/company-members', () => ({ forgetCompanyMembersCache: vi.fn() }))

import { BOOTSTRAP_LEASE_MS, ensureCompanyRoles } from '@/features/company-roles/services/company-role-bootstrap'
import { env, seedGlobalRoles } from '../../helpers/company-roles-env'

const COMPANY = 'cccccccccccccccccccccc01'
const OWNER = 'dddddddddddddddddddddd01'

const clones = () => env.Role.rows.filter((row) => row.companyId === COMPANY)
const cloneOf = (globalId: string) => clones().find((row) => row.origemRoleId === globalId)

beforeEach(() => env.reset())

describe('nascimento dos perfis da empresa (ZC-26, D2 + D3)', () => {
  it('teto = perfil do dono (criadaPor): só os globais ABAIXO dele viram clones sincronizados, na posição do global', async () => {
    const ids = seedGlobalRoles()
    env.Company.seed({ _id: COMPANY, criadaPor: OWNER, perfisIniciadosEm: null, perfisIgnorados: [] })
    env.User.seed({ _id: OWNER, authId: 'auth-dono' })
    env.assignments.set('auth-dono', { roles: [ids.gerente!], extra: { empresas: [{ companyId: COMPANY, filiais: [], regionais: [] }] } })

    const result = await ensureCompanyRoles(COMPANY)
    expect(result).toMatchObject({ iniciados: true, criados: 2 })
    expect(clones().map((row) => row.slug).sort()).toEqual(['supervisor', 'vendedor'])
    expect(cloneOf(ids.vendedor!)).toMatchObject({ sincronizado: true, posicaoHierarquia: 4, nome: 'Vendedor' })
    expect(env.Company.rows[0]!.perfisIniciadosEm).toBeInstanceOf(Date)
    expect(env.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ companyId: COMPANY, entidade: 'Perfil', acao: 'CRIAR' }))
    expect(env.publish).toHaveBeenCalledWith(expect.objectContaining({ companyId: COMPANY, event: 'company-roles-changed' }))
  })

  it('sem criadaPor (empresa da Administração), o teto é o Administrador: todos os demais globais são clonados', async () => {
    seedGlobalRoles()
    env.Company.seed({ _id: COMPANY, criadaPor: null, perfisIniciadosEm: null, perfisIgnorados: [] })
    await ensureCompanyRoles(COMPANY)
    expect(clones().map((row) => row.slug).sort()).toEqual(['diretoria', 'gerente', 'supervisor', 'vendedor'])
  })

  it('o clone força `empresa` e tira Administração/Integrações e o `*`', async () => {
    const ids = seedGlobalRoles(['admin', 'diretoria'])
    env.Role.rows.find((row) => row._id === ids.diretoria)!.permissoes = ['funnel.view', 'roles.view', 'integrations.meta.view']
    env.Role.rows.find((row) => row._id === ids.diretoria)!.escopos = []
    env.Company.seed({ _id: COMPANY, criadaPor: null, perfisIniciadosEm: null, perfisIgnorados: [] })
    await ensureCompanyRoles(COMPANY)
    const clone = cloneOf(ids.diretoria!)!
    expect(clone.escopos).toEqual(['empresa'])
    expect(clone.permissoes).toEqual(['funnel.view'])
    expect(clones().some((row) => (row.permissoes as string[]).includes('*'))).toBe(false)
  })

  it('idempotente: rodar de novo não duplica nada', async () => {
    seedGlobalRoles()
    env.Company.seed({ _id: COMPANY, criadaPor: null, perfisIniciadosEm: null, perfisIgnorados: [] })
    await ensureCompanyRoles(COMPANY)
    const total = clones().length
    expect(await ensureCompanyRoles(COMPANY)).toMatchObject({ iniciados: false, criados: 0 })
    expect(clones()).toHaveLength(total)
  })

  it('P4: os vínculos desta empresa que apontavam para um global clonado passam para o clone (auditado); os outros ficam', async () => {
    const ids = seedGlobalRoles()
    env.Company.seed({ _id: COMPANY, criadaPor: null, perfisIniciadosEm: null, perfisIgnorados: [] })
    env.User.seed({ _id: 'eeeeeeeeeeeeeeeeeeeeee01', authId: 'auth-ana' })
    env.assignments.set('auth-ana', {
      roles: [],
      extra: { empresas: [{ companyId: COMPANY, filiais: [], regionais: [], cargos: [ids.vendedor!, ids.admin!] }, { companyId: 'bbbbbbbbbbbbbbbbbbbbbbbb', filiais: [], regionais: [], cargos: [ids.vendedor!] }] },
    })
    const result = await ensureCompanyRoles(COMPANY)
    expect(result.vinculosTrocados).toBe(1)
    const empresas = env.assignments.get('auth-ana')!.extra.empresas
    expect(empresas[0]!.cargos).toEqual([cloneOf(ids.vendedor!)!._id, ids.admin])
    expect(empresas[1]!.cargos).toEqual([ids.vendedor])
    expect(env.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ entidade: 'Usuario', companyId: COMPANY, entidadeId: 'eeeeeeeeeeeeeeeeeeeeee01' }))
  })

  it('falha ao criar os clones solta a trava e não marca "pronto": a próxima chamada tenta de novo', async () => {
    seedGlobalRoles()
    env.Company.seed({ _id: COMPANY, criadaPor: null, perfisIniciadosEm: null, perfisIgnorados: [] })
    const insertMany = vi.spyOn(env.Role, 'insertMany').mockRejectedValueOnce(new Error('falhou'))
    await expect(ensureCompanyRoles(COMPANY)).rejects.toMatchObject({ status: 503, code: 'COMPANY_ROLES_BOOTSTRAP_FAILED' })
    expect(env.Company.rows[0]).toMatchObject({ perfisIniciadosEm: null, perfisIniciandoEm: null })
    expect(clones()).toHaveLength(0)
    insertMany.mockRestore()
    expect(await ensureCompanyRoles(COMPANY)).toMatchObject({ iniciados: true, criados: 4 })
    expect(env.Company.rows[0]).toMatchObject({ perfisIniciandoEm: null })
    expect(env.Company.rows[0]!.perfisIniciadosEm).toBeInstanceOf(Date)
  })

  it('queda no meio (trava vencida, clones parciais): a próxima chamada assume, reaproveita os clones e completa', async () => {
    const ids = seedGlobalRoles()
    // Simula o processo que caiu: trava antiga, "pronto" não gravado e só um clone criado.
    env.Company.seed({ _id: COMPANY, criadaPor: null, perfisIniciadosEm: null, perfisIniciandoEm: new Date(Date.now() - BOOTSTRAP_LEASE_MS - 1000), perfisIgnorados: [] })
    env.Role.seed({ companyId: COMPANY, slug: 'vendedor', nome: 'Vendedor', permissoes: [], escopos: ['empresa'], ativo: true, origemRoleId: ids.vendedor, sincronizado: true, posicaoHierarquia: 4 })

    expect(await ensureCompanyRoles(COMPANY)).toMatchObject({ iniciados: true, criados: 3 })
    expect(clones().map((row) => row.slug).sort()).toEqual(['diretoria', 'gerente', 'supervisor', 'vendedor'])
    expect(clones().filter((row) => row.origemRoleId === ids.vendedor)).toHaveLength(1)
    expect(env.Company.rows[0]!.perfisIniciadosEm).toBeInstanceOf(Date)
  })

  it('outra chamada com a trava válida: quem perde a corrida não segue como pronto — espera e, sem conclusão, 503', async () => {
    vi.useFakeTimers()
    try {
      seedGlobalRoles()
      env.Company.seed({ _id: COMPANY, criadaPor: null, perfisIniciadosEm: null, perfisIniciandoEm: new Date(), perfisIgnorados: [] })
      const pending = ensureCompanyRoles(COMPANY)
      const assertion = expect(pending).rejects.toMatchObject({ status: 503, code: 'COMPANY_ROLES_BOOTSTRAP_IN_PROGRESS' })
      await vi.runAllTimersAsync()
      await assertion
      expect(clones()).toHaveLength(0)

      // Se a outra chamada concluir durante a espera, segue normalmente (sem duplicar nada).
      const waiting = ensureCompanyRoles(COMPANY)
      env.Company.rows[0]!.perfisIniciadosEm = new Date()
      await vi.runAllTimersAsync()
      await expect(waiting).resolves.toMatchObject({ iniciados: false })
    } finally {
      vi.useRealTimers()
    }
  })

  it('perfil próprio da empresa com o slug de um global: o clone ganha sufixo em vez de falhar', async () => {
    const ids = seedGlobalRoles()
    env.Company.seed({ _id: COMPANY, criadaPor: null, perfisIniciadosEm: null, perfisIgnorados: [] })
    env.Role.seed({ companyId: COMPANY, slug: 'gerente', nome: 'Gerente local', permissoes: [], escopos: ['empresa'], ativo: true, origemRoleId: null, sincronizado: false, posicaoHierarquia: 9 })
    await ensureCompanyRoles(COMPANY)
    expect(cloneOf(ids.gerente!)).toMatchObject({ slug: 'gerente-global', sincronizado: true })
  })

  it('teto = perfil do dono DENTRO da empresa quando o vínculo dele tem um perfil dela', async () => {
    const ids = seedGlobalRoles()
    env.Company.seed({ _id: COMPANY, criadaPor: OWNER, perfisIniciadosEm: null, perfisIgnorados: [] })
    env.User.seed({ _id: OWNER, authId: 'auth-dono' })
    const [local] = env.Role.seed({ companyId: COMPANY, slug: 'gerente-local', nome: 'Gerente local', permissoes: [], escopos: ['empresa'], ativo: true, origemRoleId: null, sincronizado: false, posicaoHierarquia: 2 })
    env.assignments.set('auth-dono', { roles: [ids.admin!], extra: { empresas: [{ companyId: COMPANY, filiais: [], regionais: [], cargos: [local!._id] }] } })

    expect(await ensureCompanyRoles(COMPANY)).toMatchObject({ iniciados: true, criados: 2 })
    expect(clones().filter((row) => row.sincronizado).map((row) => row.slug).sort()).toEqual(['supervisor', 'vendedor'])
    expect(cloneOf(ids.gerente!)).toBeUndefined()
  })
})
