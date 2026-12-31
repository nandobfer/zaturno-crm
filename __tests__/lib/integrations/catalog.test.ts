import { describe, expect, it } from 'vitest'
import {
  INTEGRATIONS,
  INTEGRATION_IDS,
  INTEGRATION_ROUTE_REQUIREMENTS,
  INTEGRATION_VIEW_KEYS,
  getIntegrationDef,
} from '@/lib/integrations/catalog'
import { catalog } from '@/lib/permissions/catalog'
import { BOOTSTRAP_ROLES, getBootstrapRolePermissions } from '@/lib/permissions/bootstrap-roles'
import { requiresForPath } from '@/features/layout/utils/route-permissions'
import { ADMIN_NAV_ITEMS } from '@/features/layout/navigation'
import { AI_TABS } from '@/features/ai/constants'
import { KEY_RING_INTEGRATION_IDS } from '@/lib/integrations/key-ring'

describe('catálogo de integrações do CRM', () => {
  it('traz exatamente as integrações ativas do CRM (cópia do Smart Desk)', () => {
    expect([...INTEGRATION_IDS]).toEqual(['auth', 'perfix', 'pusher', 'smtp', 'storage_s3', 'crm_api', 'crons', 'cep', 'ai_providers', 'ai', 'ai_opencode', 'ai_gemini', 'ai_anthropic', 'ai_openai', 'ai_deepseek', 'ai_opencode_go', 'ai_command_code', 'ai_jev', 'ai_vercel_gateway', 'atendimento', 'engramind', 'tema', 'meta', 'evolution', 'marketing', 'planos', 'termos', 'landing', 'guides', 'pagamentos', 'exa', 'fx_ptax', 'models_dev'])
  })

  it('Autenticação: Google (Client ID + secret, com fallback do .env) e duração da sessão do dndicas por padrão', () => {
    const def = getIntegrationDef('auth')
    expect(def.name).toBe('Autenticação')
    // ZC-71: métodos de entrada liga/desliga (ligados por padrão), como no Ciliar.
    expect(def.publicFields.slice(0, 5).map((field) => [field.key, field.kind, field.defaultValue])).toEqual([
      ['emailPasswordEnabled', 'boolean', true],
      ['googleEnabled', 'boolean', true],
      ['clientId', 'text', undefined],
      ['sessionMaxAgeDays', 'number', 7300],
      ['sessionUpdateAgeDays', 'number', 30],
    ])
    // ZC-78: os campos de "Esqueci minha senha" vêm depois, com o padrão de fábrica da recuperação; ZC-82 (lib v0.22.0):
    // depois deles, os do "Convite por e-mail" e os da "Confirmação de cadastro", nessa ordem.
    const rest = def.publicFields.slice(5).map((field) => field.key)
    const prefixOf = (key: string) => ['passwordReset', 'invite', 'signupEmail'].find((prefix) => key.startsWith(prefix))
    expect(rest.every((key) => prefixOf(key))).toBe(true)
    expect([...new Set(rest.map(prefixOf))]).toEqual(['passwordReset', 'invite', 'signupEmail'])
    const reset = def.publicFields.filter((field) => field.key.startsWith('passwordReset'))
    expect(reset.map((field) => [field.key, field.defaultValue])).toEqual(expect.arrayContaining([
      ['passwordResetEnabled', true],
      ['passwordResetTtlMinutes', 60],
      ['passwordResetMaxPerEmailHour', 3],
      ['passwordResetMaxPerIpHour', 20],
      ['passwordResetEndSessions', true],
    ]))
    expect(def.publicFields.filter((field) => field.key === 'inviteEnabled' || field.key === 'inviteTtlHours' || field.key === 'signupEmailEnabled').map((field) => [field.key, field.defaultValue])).toEqual([
      ['inviteEnabled', true],
      ['inviteTtlHours', 168],
      ['signupEmailEnabled', true],
    ])
    expect(def.publicFields.find((field) => field.key === 'clientId')?.env).toEqual(['GOOGLE_CLIENT_ID'])
    expect(def.secretFields).toEqual([expect.objectContaining({ key: 'clientSecret', env: ['GOOGLE_CLIENT_SECRET'] })])
    // ZC-82: sem API para explorar (`apiDocs: false`), sem a chave de explorar.
    expect([def.permissions.view, def.permissions.edit, def.permissions.explore]).toEqual(['integrations.auth.view', 'integrations.auth.edit', undefined])
  })

  it('lib v0.21.0: as integrações sem API para explorar saem com `apiDocs: false`; as demais seguem sem o campo', () => {
    const withoutDocs = INTEGRATIONS.filter((def) => def.apiDocs === false).map((def) => def.id)
    expect(withoutDocs).toEqual(['auth', 'pusher', 'smtp', 'storage_s3', 'tema', 'marketing', 'termos', 'landing'])
    expect(getIntegrationDef('crm_api').apiDocs).toBeUndefined()
    // ZC-82: nenhuma delas tem a chave de explorar (o card não aparece e a chave não teria efeito).
    expect(INTEGRATIONS.filter((def) => def.apiDocs === false && def.permissions.explore).map((def) => def.id)).toEqual([])
  })

  it('Engramind: URL base e token do app editáveis; token do agente e segredo do webhook só pela configuração automática', () => {
    const def = getIntegrationDef('engramind')
    expect(def.publicFields.map((field) => [field.key, field.kind, field.required ?? false])).toEqual([
      ['baseUrl', 'url', true],
      ['publicAppUrl', 'url', false],
    ])
    expect(def.secretFields.map((field) => [field.key, field.managed ?? false])).toEqual([
      ['appToken', false],
      ['webhookSecret', true],
      ['agentToken', true],
      ['assistantAgentToken', true],
      ['garimpeiroAgentToken', true],
    ])
    expect(def.secretFields.find((field) => field.key === 'appToken')?.env).toEqual(['ENGRAMIND_APP_TOKEN'])
    expect([def.permissions.view, def.permissions.edit, def.permissions.explore]).toEqual(['integrations.engramind.view', 'integrations.engramind.edit', 'integrations.engramind.explore'])
  })

  it('Atendimento: só preferências, com o perfil no balão "só de quem não é o responsável" por padrão', () => {
    const def = getIntegrationDef('atendimento')
    expect(def.secretFields).toEqual([])
    expect(def.publicFields.map((field) => [field.key, field.kind, field.defaultValue])).toEqual([['perfilNoBalao', 'segmented', 'outros']])
  })

  it('Meta: só o que vale para todas as empresas (versão da Graph, mídia recebida, token do webhook, App do Zaturno)', () => {
    const def = getIntegrationDef('meta')
    expect(def.publicFields.map((field) => [field.key, field.defaultValue ?? null])).toEqual([['graphApiVersion', 'v23.0'], ['inboundMediaMode', 'storage'], ['zaturnoAppId', null], ['sdkVersion', 'v27.0'], ['embeddedSignupConfigId', '1471217707689297'], ['leadAdsConfigId', null]])
    const sdk = def.publicFields.find((field) => field.key === 'sdkVersion')!
    expect(sdk.kind).toBe('select')
    expect(sdk.options?.map((option) => option.value)).toEqual(['v27.0', 'v26.0', 'v25.0', 'v24.0', 'v23.0'])
    expect(def.secretFields.map((field) => [field.key, field.required ?? false])).toEqual([['webhookVerifyToken', true], ['zaturnoAppSecret', false], ['leadAdsVerifyToken', false]])
    expect([def.permissions.view, def.permissions.edit, def.permissions.explore]).toEqual(['integrations.meta.view', 'integrations.meta.edit', 'integrations.meta.explore'])
  })

  it('Evolution API (ZC-47): endereço do servidor, endereço do Zaturno para os eventos e a chave global, sem API para explorar', () => {
    const def = getIntegrationDef('evolution')
    expect(def.publicFields.map((field) => [field.key, field.kind, field.required ?? false])).toEqual([
      ['serverUrl', 'url', true],
      ['webhookBaseUrl', 'url', false],
    ])
    expect(def.secretFields.map((field) => [field.key, field.required ?? false])).toEqual([['apiKey', true]])
    expect([def.permissions.view, def.permissions.edit, def.permissions.explore]).toEqual(['integrations.evolution.view', 'integrations.evolution.edit', undefined])
  })

  it('ZC-75: os provedores de IA são integrações-filhas de "Provedores de IA"; "Agentes" fica na lista principal', () => {
    for (const id of ['ai_opencode', 'ai_gemini', 'ai_anthropic', 'ai_openai', 'ai_deepseek', 'ai_opencode_go', 'ai_command_code', 'ai_jev', 'ai_vercel_gateway'] as const) expect(getIntegrationDef(id)?.parent).toBe('ai_providers')
    expect(getIntegrationDef('ai_providers')?.parent).toBeUndefined()
    expect(getIntegrationDef('ai')?.parent).toBeUndefined()
    expect([getIntegrationDef('ai_providers').name, getIntegrationDef('ai').name]).toEqual(['Provedores de IA', 'Agentes'])
  })

  it('ZC-75: a API key de cada provedor por chave é do chaveiro (sem .env), com as permissões da IA de sempre', () => {
    const children = INTEGRATIONS.filter((def) => def.parent === 'ai_providers')
    expect(children.map((def) => def.name)).toEqual(['OpenCode', 'Gemini', 'Anthropic', 'OpenAI', 'DeepSeek', 'OpenCode Go', 'Command Code', 'JEV', 'Vercel AI Gateway'])
    expect(KEY_RING_INTEGRATION_IDS).toEqual(['ai_gemini', 'ai_anthropic', 'ai_openai', 'ai_deepseek', 'ai_opencode_go', 'ai_command_code', 'ai_jev', 'ai_vercel_gateway'])
    for (const id of KEY_RING_INTEGRATION_IDS) expect(getIntegrationDef(id).secretFields.find((field) => field.keyRing)?.env, id).toBeUndefined()
    for (const def of [getIntegrationDef('ai_providers'), getIntegrationDef('ai'), ...children]) expect([def.permissions.view, def.permissions.edit, def.permissions.explore], def.id).toEqual(['integrations.ai.view', 'integrations.ai.edit', 'integrations.ai.explore'])
  })

  it('ZC-75: na página "Agentes", o Agente Atendente é a primeira aba (e a padrão) e os custos ficam por último', () => {
    expect([...AI_TABS]).toEqual(['agente-vendedor', 'agente-classificador', 'agente-garimpeiro', 'assistente', 'resumo', 'transcricao', 'leitura-documentos', 'custos'])
  })

  it('cada integração tem visualizar, editar e explorar no catálogo, exigindo a visualização (Tema, Marketing, Evolution API, Planos, Termos, Landing Page, Guias, Pagamentos, Exa.ai, Perfix e, desde a ZC-82, Autenticação, Pusher, SMTP e Storage S3 não têm API para explorar)', () => {
    for (const def of INTEGRATIONS) {
      if (['tema', 'marketing', 'evolution', 'planos', 'termos', 'landing', 'guides', 'pagamentos', 'exa', 'perfix', 'auth', 'pusher', 'smtp', 'storage_s3'].includes(def.id)) expect(def.permissions.explore).toBeUndefined()
      else expect(def.permissions.explore, def.id).toMatch(/^integrations\.[a-z0-9_]+\.explore$/)
      for (const key of [def.permissions.view, def.permissions.edit, def.permissions.explore].filter((key) => key !== undefined)) expect(catalog.isKnownKey(key), key).toBe(true)
      expect(catalog.requiredViewFor(def.permissions.edit)).toBe(def.permissions.view)
      if (def.permissions.explore) expect(catalog.requiredViewFor(def.permissions.explore)).toBe(def.permissions.view)
      expect(catalog.meta.get(def.permissions.edit)?.sensitive).toBe(true)
    }
    expect(catalog.isKnownKey('integrations.crons.run')).toBe(true)
  })

  it('ZC-9: Planos e Termos e privacidade: só visualizar e editar (sensível), configurados em cards próprios', () => {
    for (const id of ['planos', 'termos'] as const) {
      const def = getIntegrationDef(id)
      expect([def.permissions.view, def.permissions.edit]).toEqual([`integrations.${id}.view`, `integrations.${id}.edit`])
      expect(catalog.isKnownKey(`integrations.${id}.explore`)).toBe(false)
      expect(def.publicFields).toEqual([])
      expect(def.secretFields).toEqual([])
    }
    expect(getIntegrationDef('termos').name).toBe('Termos e privacidade')
  })

  it('ZC-23: Pagamentos: gateway e modo, uma chave por modo (exigida só no modo dela) e segredos do webhook só pelo registro', () => {
    const def = getIntegrationDef('pagamentos')
    expect(def.name).toBe('Pagamentos')
    expect(def.publicFields.map((field) => [field.key, field.kind, field.defaultValue, field.required ?? false])).toEqual([
      ['gateway', 'segmented', 'abacatepay', true],
      ['modo', 'segmented', 'teste', true],
    ])
    expect(def.secretFields.map((field) => [field.key, field.managed ?? false, field.requiredWhen ?? null])).toEqual([
      ['apiKeyTeste', false, { field: 'modo', equals: 'teste' }],
      ['apiKeyProducao', false, { field: 'modo', equals: 'producao' }],
      ['webhookSecretTeste', true, null],
      ['webhookSecretAnteriorTeste', true, null],
      ['webhookSecretProducao', true, null],
      ['webhookSecretAnteriorProducao', true, null],
    ])
    expect([def.permissions.view, def.permissions.edit]).toEqual(['integrations.pagamentos.view', 'integrations.pagamentos.edit'])
    expect(catalog.meta.get('integrations.pagamentos.edit')?.sensitive).toBe(true)
    expect(def.streamsDebugOverPusher).toBe(true)
  })

  it('ZC-14: Landing Page: só visualizar e editar (sensível), configurada num card próprio', () => {
    const def = getIntegrationDef('landing')
    expect(def.name).toBe('Landing Page')
    expect([def.permissions.view, def.permissions.edit]).toEqual(['integrations.landing.view', 'integrations.landing.edit'])
    expect(catalog.isKnownKey('integrations.landing.explore')).toBe(false)
    expect(catalog.meta.get('integrations.landing.edit')?.sensitive).toBe(true)
    expect(def.publicFields).toEqual([])
    expect(def.secretFields).toEqual([])
  })

  it('Tema: só visualizar e editar (sensível), configurado num card próprio', () => {
    const def = getIntegrationDef('tema')
    expect([def.permissions.view, def.permissions.edit]).toEqual(['integrations.tema.view', 'integrations.tema.edit'])
    expect(catalog.isKnownKey('integrations.tema.explore')).toBe(false)
    expect(def.publicFields).toEqual([])
    expect(def.secretFields).toEqual([])
  })

  it('ZC-71: Perfix só visualiza e edita (sensível) o perfil padrão; sem campos nem API para explorar', () => {
    const def = getIntegrationDef('perfix')
    expect([def.permissions.view, def.permissions.edit, def.permissions.explore]).toEqual(['integrations.perfix.view', 'integrations.perfix.edit', undefined])
    expect(catalog.meta.get('integrations.perfix.edit')?.sensitive).toBe(true)
    expect(def.publicFields).toEqual([])
    expect(def.secretFields).toEqual([])
  })

  it('ZC-71: Pusher, SMTP, Storage S3 e Crons vêm da biblioteca com os mesmos ids e campos', () => {
    for (const id of ['pusher', 'smtp', 'storage_s3', 'crons'] as const) expect(getIntegrationDef(id).source, id).toBe('library')
    expect(getIntegrationDef('crons').publicFields.find((field) => field.key === 'jobs')?.kind).toBe('cron-jobs')
  })

  it('ZC-71 v3: as integrações dos módulos aparecem como "Biblioteca", com os ids, as chaves e as permissões do CRM', () => {
    // ZC-76: Planos, Landing Page e Guias passam a vir de módulos da biblioteca.
    const modules = ['auth', 'perfix', 'exa', 'fx_ptax', 'models_dev', 'tema', 'termos', 'pagamentos', 'engramind', 'planos', 'landing', 'guides', 'ai_providers', 'ai', 'ai_gemini', 'ai_jev'] as const
    for (const id of modules) expect(getIntegrationDef(id).source, id).toBe('library')
    for (const id of ['meta', 'evolution', 'atendimento', 'cep', 'crm_api'] as const) expect(getIntegrationDef(id).source, id).not.toBe('library')
    expect(getIntegrationDef('fx_ptax').permissions.view).toBe('integrations.ai.view')
    expect(getIntegrationDef('exa').secretFields.map((field) => field.key)).toEqual(['apiKey'])
    expect(getIntegrationDef('engramind').secretFields.map((field) => field.key)).toEqual(['appToken', 'webhookSecret', 'agentToken', 'assistantAgentToken', 'garimpeiroAgentToken'])
    expect(getIntegrationDef('engramind').publicFields.find((field) => field.key === 'baseUrl')?.env).toEqual(['ENGRAMIND_BASE_URL'])
  })

  it('nenhum cargo inicial além do Administrador recebe permissões de integração', () => {
    for (const role of BOOTSTRAP_ROLES.filter((r) => r.slug !== 'admin')) {
      expect(getBootstrapRolePermissions(role.slug).some((key) => key.startsWith('integrations.')), role.slug).toBe(false)
    }
  })

  it('menu "Integrações" fica em Administração e cada página de detalhe exige a própria chave', () => {
    const item = ADMIN_NAV_ITEMS.find((i) => i.label === 'Integrações')!
    expect(item.requires).toEqual(INTEGRATION_VIEW_KEYS)
    expect(requiresForPath('/administracao/integracoes/smtp', 'admin')).toEqual(['integrations.smtp.view'])
    expect(Object.keys(INTEGRATION_ROUTE_REQUIREMENTS)).toHaveLength(INTEGRATIONS.length)
  })

  it('API do CRM é interna, sem segredos e com documentação gerenciada', () => {
    const def = getIntegrationDef('crm_api')
    expect(def.secretFields).toEqual([])
    expect(def.managedSwaggerPath).toBe('/api/openapi.json')
  })


  it('Consulta de CEP: só a URL, sem default (vazio desliga a busca) e com fallback no CEP_API_URL', () => {
    const def = getIntegrationDef('cep')
    expect(def.secretFields).toEqual([])
    expect(def.publicFields.map((f) => [f.key, f.env, f.defaultValue, f.required])).toEqual([['url', ['CEP_API_URL'], undefined, undefined]])
  })

  it('o Pusher não retransmite os próprios logs de debug pelo Pusher', () => {
    expect(INTEGRATIONS.filter((def) => !def.streamsDebugOverPusher).map((def) => def.id)).toEqual(['pusher'])
  })

  it('nenhuma rotina padrão dispara ou agenda campanhas', () => {
    const jobs = getIntegrationDef('crons').publicFields.find((field) => field.key === 'jobs')?.defaultValue as { id: string; path?: string }[]
    expect(jobs.some((job) => /campa/i.test(`${job.id}${job.path ?? ''}`))).toBe(false)
  })
})
