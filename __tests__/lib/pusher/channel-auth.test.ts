import { describe, expect, it, vi } from 'vitest'
import { buildAuthContext, buildCompanyContext } from '@/lib/auth/context'
import { isChannelAuthorized, parseChannel, type ChannelAuthDeps } from '@/lib/pusher/channel-auth'
import { IDS, makeCompany, makeRoleRow, makeUser, vinculo } from '../../helpers/auth'

function deps(canAccessConversation = true): ChannelAuthDeps {
  return {
    companyContextById: async (auth, companyId) => buildCompanyContext(auth, makeCompany(companyId)),
    canAccessConversation: vi.fn(async () => canAccessConversation),
  }
}

const auth = (roles: string[], filiais = [IDS.branch1]) => buildAuthContext(makeUser(roles, [vinculo(IDS.companyA, filiais)]))

describe('autorização dos canais privados', () => {
  it('interpreta os nomes de canal', () => {
    expect(parseChannel(`private-company-${IDS.companyA}-all`)).toEqual({ kind: 'company-all', companyId: IDS.companyA })
    expect(parseChannel('private-company-x-all')).toEqual({ kind: 'unknown' })
    expect(parseChannel('public-qualquer')).toEqual({ kind: 'unknown' })
  })

  it('canal -all exige vínculo e filial global; Vendedor (restrito) não assina', async () => {
    const channel = `private-company-${IDS.companyA}-all`
    expect(await isChannelAuthorized(auth(['diretoria']), channel, deps())).toBe(true)
    expect(await isChannelAuthorized(auth(['vendedor']), channel, deps())).toBe(false)
  })

  it('Cadastros da empresa (ZC-17) não abrem o -all: o canal leva eventos de funil, conversas e campanhas', async () => {
    const onlyKeys = (keys: string[]) => buildAuthContext(makeUser([], [vinculo(IDS.companyA)], { cargos: [makeRoleRow('perfil-teste', { permissoes: keys })] }))
    for (const key of ['company.data.view', 'company.branches.edit', 'company.branches.import', 'company.users.view']) {
      expect(await isChannelAuthorized(onlyKeys([key]), `private-company-${IDS.companyA}-all`, deps())).toBe(false)
      expect(await isChannelAuthorized(onlyKeys([key]), `private-company-${IDS.companyA}-branch-${IDS.branch1}`, deps())).toBe(false)
    }
    // Com uma chave de recurso (ex.: Meu plano), o indicador de filiais acompanha o consumo em tempo real.
    expect(await isChannelAuthorized(onlyKeys(['company.data.view', 'company_plan.view']), `private-company-${IDS.companyA}-all`, deps())).toBe(true)
  })

  it('canal de filial: só filiais do escopo do usuário', async () => {
    expect(await isChannelAuthorized(auth(['vendedor']), `private-company-${IDS.companyA}-branch-${IDS.branch1}`, deps())).toBe(true)
    expect(await isChannelAuthorized(auth(['vendedor']), `private-company-${IDS.companyA}-branch-${IDS.branch2}`, deps())).toBe(false)
  })

  it('empresa sem vínculo não é autorizada para perfil restrito por empresa (companyId vem do nome do canal)', async () => {
    expect(await isChannelAuthorized(auth(['diretoria']), `private-company-${IDS.companyB}-all`, deps())).toBe(false)
  })

  it('perfil sem restrição por empresa (Administrador) assina canal de empresa sem vínculo', async () => {
    expect(await isChannelAuthorized(auth(['admin']), `private-company-${IDS.companyB}-all`, deps())).toBe(true)
  })

  it('canal de conversa delega a checagem de escopo da conversa', async () => {
    const channel = `private-company-${IDS.companyA}-conversation-${IDS.branch2}`
    expect(await isChannelAuthorized(auth(['vendedor']), channel, deps(true))).toBe(true)
    expect(await isChannelAuthorized(auth(['vendedor']), channel, deps(false))).toBe(false)
  })

  it('canal global de integração exige integrations.{id}.view', async () => {
    expect(await isChannelAuthorized(auth(['admin']), 'private-integration-smtp', deps())).toBe(true)
    expect(await isChannelAuthorized(auth(['gerente']), 'private-integration-smtp', deps())).toBe(false)
    expect(await isChannelAuthorized(auth(['admin']), 'private-integration-inexistente', deps())).toBe(false)
  })

  it('ZC-75: Provedores de IA, Agentes e os provedores customizados abrem com integrations.ai.view (e só com ela)', async () => {
    const onlyKeys = (keys: string[]) => buildAuthContext(makeUser([], [], { cargos: [makeRoleRow('perfil-ia', { permissoes: keys })] }))
    for (const channel of ['private-integration-ai_providers', 'private-integration-ai', 'private-integration-ai_gemini', 'private-integration-ai_custom_meu-llm']) {
      expect(await isChannelAuthorized(onlyKeys(['integrations.ai.view']), channel, deps()), channel).toBe(true)
      expect(await isChannelAuthorized(onlyKeys(['integrations.smtp.view']), channel, deps()), channel).toBe(false)
    }
    expect(await isChannelAuthorized(onlyKeys(['integrations.ai.view']), 'private-integration-ai_custom_', deps())).toBe(false)
  })

  it('ZC-96: canal de Marketing exige a permissão do módulo; recebimentos, também o alcance da empresa inteira', async () => {
    const withKeys = (permissoes: string[], extra: object = {}) => buildAuthContext(makeUser([], [vinculo(IDS.companyA, [IDS.branch1])], { cargos: [makeRoleRow('perfil-teste', { permissoes, ...extra })] }))
    const allowed = async (who: ReturnType<typeof withKeys>) => [await isChannelAuthorized(who, `private-company-${IDS.companyA}-marketing`, deps()), await isChannelAuthorized(who, `private-company-${IDS.companyA}-marketing-receipts`, deps())]
    expect(await allowed(withKeys(['funnel.view']))).toEqual([false, false])
    expect(await allowed(withKeys(['marketing.view']))).toEqual([true, true])
    expect(await allowed(withKeys(['marketing.configure']))).toEqual([true, true])
    for (const escopos of [['empresa', 'filial'], ['empresa', 'carteira']]) expect(await allowed(withKeys(['marketing.view'], { escopos }))).toEqual([true, false])
    expect(await isChannelAuthorized(auth(['diretoria']), `private-company-${IDS.companyB}-marketing`, deps())).toBe(false)
  })

  it('ZC-96: com limite, o recebimento só chega pela filial e pelo responsável que a consulta alcança', async () => {
    const root = `private-company-${IDS.companyA}-marketing-receipts`
    const who = (permissoes: string[], escopos: string[], filiais = [IDS.branch1]) => buildAuthContext(makeUser([], [vinculo(IDS.companyA, filiais)], { cargos: [makeRoleRow('perfil-teste', { permissoes, escopos })] }))
    const allowed = (person: ReturnType<typeof who>, suffix: string) => isChannelAuthorized(person, `${root}${suffix}`, deps())
    const both = ['marketing.view', 'funnel.view']
    const branch = who(both, ['empresa', 'filial'])
    expect([await allowed(branch, `-${IDS.branch1}-all`), await allowed(branch, `-${IDS.branch2}-all`), await allowed(branch, '-all-all'), await allowed(branch, '')]).toEqual([true, false, false, false])
    const seller = who(both, ['empresa', 'filial', 'carteira'])
    expect([await allowed(seller, `-${IDS.branch1}-${IDS.user}`), await allowed(seller, `-${IDS.branch1}-none`), await allowed(seller, `-${IDS.branch1}-all`), await allowed(seller, `-${IDS.branch1}-${IDS.branch2}`)]).toEqual([true, true, false, false])
    expect(await allowed(who(both, ['empresa', 'filial'], []), `-${IDS.branch1}-all`)).toBe(false)
    for (const keys of [['funnel.view'], ['marketing.view'], ['marketing.configure', 'funnel.view']]) expect(await allowed(who(keys, ['empresa', 'filial']), `-${IDS.branch1}-all`)).toBe(false)
  })

  it('canal de usuário só para o próprio usuário', async () => {
    expect(await isChannelAuthorized(auth(['vendedor']), `private-user-${IDS.user}`, deps())).toBe(true)
    expect(await isChannelAuthorized(auth(['vendedor']), 'private-user-outro', deps())).toBe(false)
  })

  it('canal do Tema da plataforma: qualquer usuário autenticado (sem dado de empresa); nome parecido não vale', async () => {
    expect(parseChannel('private-platform-theme')).toEqual({ kind: 'platform-theme' })
    expect(await isChannelAuthorized(auth(['vendedor']), 'private-platform-theme', deps())).toBe(true)
    expect(await isChannelAuthorized(auth(['admin']), 'private-platform-theme', deps())).toBe(true)
    expect(await isChannelAuthorized(auth(['vendedor']), 'private-platform-theme-x', deps())).toBe(false)
  })

  it('canal da aparência do assistente: qualquer usuário autenticado (sem dado de empresa); nome parecido não vale', async () => {
    expect(parseChannel('private-assistant')).toEqual({ kind: 'assistant-appearance' })
    expect(await isChannelAuthorized(auth(['vendedor']), 'private-assistant', deps())).toBe(true)
    expect(await isChannelAuthorized(auth(['admin']), 'private-assistant', deps())).toBe(true)
    expect(await isChannelAuthorized(auth(['vendedor']), 'private-assistant-x', deps())).toBe(false)
  })
})
