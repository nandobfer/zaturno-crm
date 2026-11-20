import { describe, expect, it } from 'vitest'
import { activeRoleIds, allRolesState, cellFilled, cellState, combinationCounts, companyMarked, companyReading, isBlocked, matrixRoles } from '@/features/learning/utils/access-matrix'

const companies = [
  { id: 'c1', nome: 'Órbita Pneus', ativa: true },
  { id: 'c2', nome: 'McDonalds', ativa: true },
  { id: 'c3', nome: 'Royal Enfield', ativa: false },
]
const roles = [
  { id: 'adm', nome: 'Administrador', cor: 'vermelho', ativo: true, isAdmin: true },
  { id: 'r1', nome: 'Diretoria', cor: 'violeta', ativo: true, isAdmin: false },
  { id: 'r2', nome: 'Gerente', cor: 'azul', ativo: true, isAdmin: false },
  { id: 'r3', nome: 'Antigo', cor: 'cinza', ativo: false, isAdmin: false },
]

describe('grade de acesso (empresa × perfil)', () => {
  it('o Administrador não vira coluna', () => {
    expect(matrixRoles(roles).map((role) => role.id)).toEqual(['r1', 'r2', 'r3'])
  })

  it('"Marcar todos" libera os perfis ativos, fora o Administrador e os inativos', () => {
    expect(activeRoleIds(roles)).toEqual(['r1', 'r2'])
  })

  it('"Todas as empresas" libera todas; senão só os ids marcados', () => {
    expect(companyMarked({ todas: true, ids: [] }, 'c3')).toBe(true)
    expect(companyMarked({ todas: false, ids: ['c1'] }, 'c1')).toBe(true)
    expect(companyMarked({ todas: false, ids: ['c1'] }, 'c2')).toBe(false)
  })

  it('o quadrado só preenche com empresa E perfil liberados; perfil inativo nunca preenche', () => {
    const access = { todas: false, ids: ['c1'] }
    expect(cellFilled(access, ['r1'], [], companies[0]!, roles[1]!)).toBe(true)
    expect(cellFilled(access, ['r1'], [], companies[1]!, roles[1]!)).toBe(false)
    expect(cellFilled(access, [], [], companies[0]!, roles[1]!)).toBe(false)
    expect(cellFilled(access, ['r3'], [], companies[0]!, roles[3]!)).toBe(false)
  })

  it('exceção bloqueia só o par (empresa, perfil): os outros perfis dessa empresa e esse perfil nas outras empresas continuam vendo', () => {
    const access = { todas: false, ids: ['c1', 'c2'] }
    const excecoes = [{ empresaId: 'c2', perfilId: 'r2' }]
    expect(isBlocked(excecoes, 'c2', 'r2')).toBe(true)
    expect(isBlocked(excecoes, 'c1', 'r2')).toBe(false)
    expect(cellState(access, ['r1', 'r2'], excecoes, companies[1]!, roles[2]!)).toBe('blocked')
    expect(cellState(access, ['r1', 'r2'], excecoes, companies[1]!, roles[1]!)).toBe('granted')
    expect(cellState(access, ['r1', 'r2'], excecoes, companies[0]!, roles[2]!)).toBe('granted')
  })

  it('empresa ou perfil não liberado é "off" mesmo com exceção guardada (o quadrado não tem o que escolher)', () => {
    const excecoes = [{ empresaId: 'c2', perfilId: 'r2' }]
    expect(cellState({ todas: false, ids: ['c1'] }, ['r1', 'r2'], excecoes, companies[1]!, roles[2]!)).toBe('off')
    expect(cellState({ todas: false, ids: ['c2'] }, ['r1'], excecoes, companies[1]!, roles[2]!)).toBe('off')
    expect(cellState({ todas: false, ids: ['c2'] }, ['r3'], [{ empresaId: 'c2', perfilId: 'r3' }], companies[1]!, roles[3]!)).toBe('off')
  })

  it('conta N de M e as exceções: marcadas × marcados menos os bloqueados, sobre empresas × perfis da grade (sem o Administrador)', () => {
    expect(combinationCounts(companies, roles, { todas: false, ids: ['c1', 'c2'] }, ['r1'])).toEqual({ granted: 2, blocked: 0, total: 9 })
    // A empresa c3 está inativa: com "Todas" ligada ela não conta (só c1 e c2 × r1 e r2).
    expect(combinationCounts(companies, roles, { todas: true, ids: [] }, ['r1', 'r2'])).toEqual({ granted: 4, blocked: 0, total: 9 })
    expect(combinationCounts(companies, roles, { todas: true, ids: [] }, ['r1', 'r2'], [{ empresaId: 'c2', perfilId: 'r2' }])).toEqual({ granted: 3, blocked: 1, total: 9 })
    expect(combinationCounts(companies, roles, { todas: false, ids: [] }, ['r1', 'r2'])).toEqual({ granted: 0, blocked: 0, total: 9 })
    expect(combinationCounts([], roles, { todas: true, ids: [] }, ['r1'])).toEqual({ granted: 0, blocked: 0, total: 0 })
  })

  it('empresa inativa nunca dá acesso: o quadrado é "off" mesmo liberada, a contagem fica em 0 e a leitura explica', () => {
    const inativa = companies[2]!
    expect(cellState({ todas: false, ids: ['c3'] }, ['r1'], [], inativa, roles[1]!)).toBe('off')
    expect(cellState({ todas: true, ids: [] }, ['r1'], [{ empresaId: 'c3', perfilId: 'r1' }], inativa, roles[1]!)).toBe('off')
    expect(combinationCounts([inativa], roles, { todas: false, ids: ['c3'] }, ['r1', 'r2'])).toEqual({ granted: 0, blocked: 0, total: 3 })
    expect(companyReading({ todas: false, ids: ['c3'] }, ['r1'], [], inativa, roles)).toBe('Liberada, mas a empresa está inativa: ninguém vê o curso por ela.')
  })

  it('exceção de um par que a grade não mostra como bloqueado (empresa fora do curso) não entra na contagem', () => {
    expect(combinationCounts(companies, roles, { todas: false, ids: ['c1'] }, ['r1'], [{ empresaId: 'c2', perfilId: 'r1' }])).toEqual({ granted: 1, blocked: 0, total: 9 })
  })

  it('"todos os perfis" vale para os ativos: parcial é "some", todos os ativos é "all", nenhum é "none"', () => {
    expect(allRolesState(roles, [])).toBe('none')
    expect(allRolesState(roles, ['r1'])).toBe('some')
    expect(allRolesState(roles, ['r1', 'r2'])).toBe('all')
    // Só o inativo marcado não conta como "todos".
    expect(allRolesState(roles, ['r3'])).toBe('some')
    expect(allRolesState(roles.filter((role) => role.isAdmin), [])).toBe('none')
  })

  it('leitura da empresa para leitor de tela: não liberada, sem perfil ativo, com a lista de perfis e com os bloqueados', () => {
    expect(companyReading({ todas: false, ids: [] }, ['r1'], [], companies[0]!, roles)).toBe('Empresa não liberada.')
    expect(companyReading({ todas: false, ids: ['c1'] }, ['r3'], [], companies[0]!, roles)).toBe('Liberada, mas nenhum perfil ativo está liberado.')
    expect(companyReading({ todas: true, ids: [] }, ['r1', 'r2'], [], companies[1]!, roles)).toBe('Vê o curso com os perfis: Diretoria, Gerente.')
    expect(companyReading({ todas: true, ids: [] }, ['r1', 'r2'], [{ empresaId: 'c2', perfilId: 'r2' }], companies[1]!, roles)).toBe('Vê o curso com os perfis: Diretoria. Bloqueado nesta empresa: Gerente.')
    expect(companyReading({ todas: true, ids: [] }, ['r2'], [{ empresaId: 'c2', perfilId: 'r2' }], companies[1]!, roles)).toBe('Nenhum perfil vê o curso nesta empresa. Bloqueado nesta empresa: Gerente.')
  })
})
