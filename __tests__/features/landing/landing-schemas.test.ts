import { describe, expect, it } from 'vitest'
import { DEFAULT_LANDING_CONTENT as content } from '@/features/landing/content'
import { landingContentSchema, landingPublishSchema, storedLandingContentSchema, type LandingContent } from '@/features/landing/schemas'
import { sameLandingContent } from '@/features/landing/utils/landing-content'
import { landingNavItems, visibleLandingSections } from '@/features/landing/utils/landing-sections'
import { agentPageNavItems, landingAgentsNav } from '@/features/landing/utils/agent-nav'
import { DEFAULT_AGENTS_HIGHLIGHT } from '@/features/landing/agents-highlight-schema'

const errorsOf = (value: unknown) => {
  const result = landingContentSchema.safeParse(value)
  return result.success ? [] : result.error.issues.map((issue) => issue.message)
}
const features = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `r${i}`, icone: 'chart' as const, titulo: `R${i}`, texto: 'x' }))
const steps = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `p${i}`, titulo: `P${i}`, texto: 'x' }))

describe('conteúdo da página de apresentação (ZC-14)', () => {
  it('o conteúdo de fábrica é válido e é o da página atual (rede do início ligada, todas as seções visíveis)', () => {
    expect(landingContentSchema.parse(content)).toEqual(content)
    expect(content.particulas.redeNoInicio).toBe(true)
    expect(content.secoes).toEqual([
      { id: 'recursos', visivel: true },
      { id: 'como-funciona', visivel: true },
      { id: 'planos', visivel: true },
      { id: 'convite', visivel: true },
    ])
  })

  it('limites das listas: recursos 1–9, passos 1–6, destaques 0–5', () => {
    expect(errorsOf({ ...content, recursos: { ...content.recursos, itens: [] } })).toEqual(['Mantenha ao menos 1 recurso(s)'])
    expect(errorsOf({ ...content, recursos: { ...content.recursos, itens: features(9) } })).toEqual([])
    expect(errorsOf({ ...content, recursos: { ...content.recursos, itens: features(10) } })).toEqual(['Use no máximo 9 recurso(s)'])
    expect(errorsOf({ ...content, passos: { ...content.passos, itens: steps(7) } })).toEqual(['Use no máximo 6 passo(s)'])
    expect(errorsOf({ ...content, passos: { ...content.passos, itens: [] } })).toEqual(['Mantenha ao menos 1 passo(s)'])
    expect(errorsOf({ ...content, inicio: { ...content.inicio, destaques: [] } })).toEqual([])
    const six = Array.from({ length: 6 }, (_, i) => ({ id: `d${i}`, texto: 'x' }))
    expect(errorsOf({ ...content, inicio: { ...content.inicio, destaques: six } })).toEqual(['Use no máximo 5 destaques'])
  })

  it('seções: cada uma exatamente uma vez; ícone fora da lista e texto vazio recusados (mensagens em pt-BR)', () => {
    const repeated = [...content.secoes.slice(0, 3), { id: 'recursos', visivel: true }]
    expect(errorsOf({ ...content, secoes: repeated })).toEqual(['Cada seção precisa aparecer uma vez na ordem'])
    expect(errorsOf({ ...content, secoes: content.secoes.slice(0, 3) })).toEqual(['Cada seção precisa aparecer uma vez na ordem'])
    expect(errorsOf({ ...content, recursos: { ...content.recursos, itens: [{ ...features(1)[0]!, icone: 'rocket' }] } })).toEqual(['Escolha um ícone'])
    expect(errorsOf({ ...content, convite: { ...content.convite, titulo: '   ' } })).toEqual(['Informe o título'])
    expect(errorsOf({ ...content, seo: { ...content.seo, titulo: 'x'.repeat(71) } })).toEqual(['Use no máximo 70 caracteres'])
    expect(errorsOf({ ...content, extra: 1 })).toHaveLength(1)
  })

  it('publicação: notas opcionais (padrão vazio) e no máximo 500 caracteres', () => {
    expect(landingPublishSchema.parse({ conteudo: content }).notas).toBe('')
    expect(landingPublishSchema.safeParse({ conteudo: content, notas: 'x'.repeat(501) }).success).toBe(false)
  })

  it('mesmo conteúdo: ignora espaços nas pontas e a ordem das chaves; mudança de ordem das seções conta', () => {
    const { seo, ...rest } = content
    const reordered = { ...rest, seo: { descricao: seo.descricao, titulo: `  ${seo.titulo} ` } } as LandingContent
    expect(sameLandingContent(reordered, content)).toBe(true)
    expect(sameLandingContent({ ...content, secoes: [...content.secoes].reverse() }, content)).toBe(false)
    expect(sameLandingContent({ ...content, particulas: { redeNoInicio: false } }, content)).toBe(false)
  })
})

describe('seções e menu do topo', () => {
  const custom: LandingContent = {
    ...content,
    passos: { ...content.passos, rotuloMenu: 'Passo a passo' },
    secoes: [
      { id: 'convite', visivel: true },
      { id: 'como-funciona', visivel: true },
      { id: 'recursos', visivel: false },
      { id: 'planos', visivel: true },
    ],
  }

  it('só as visíveis, na ordem publicada; Planos some sem plano ativo', () => {
    expect(visibleLandingSections(custom.secoes, { hasPlans: true })).toEqual(['convite', 'como-funciona', 'planos'])
    expect(visibleLandingSections(custom.secoes, { hasPlans: false })).toEqual(['convite', 'como-funciona'])
  })

  it('menu: mesma ordem, nomes publicados e sem âncora para o convite final', () => {
    expect(landingNavItems(custom, { hasPlans: true })).toEqual([
      { id: 'como-funciona', label: 'Passo a passo', href: '#como-funciona' },
      { id: 'planos', label: 'Planos', href: '#planos' },
    ])
  })
})

describe('páginas dos agentes (ZC-58)', () => {
  const agentes = content.agentes
  const withAgent = <K extends keyof typeof agentes>(key: K, page: unknown) => ({ ...content, agentes: { ...agentes, [key]: page } })
  const demo = <K extends 'atendente' | 'classificador' | 'assistente' | 'garimpeiro'>(key: K, roteiro: unknown) =>
    withAgent(key, { ...agentes[key], demonstracao: { ...agentes[key].demonstracao, roteiro } })

  it('leitura do gravado: versão sem o bloco agentes (publicada antes) é válida e recebe as páginas de fábrica; idem por página', () => {
    const { agentes: _agentes, ...legacy } = content
    expect(storedLandingContentSchema.parse(legacy).agentes).toEqual(agentes)
    const { garimpeiro: _garimpeiro, ...partial } = agentes
    expect(storedLandingContentSchema.parse({ ...content, agentes: partial }).agentes.garimpeiro).toEqual(agentes.garimpeiro)
  })

  it('publicação: sem o bloco agentes, sem uma página ou sem o menu é recusada (nunca vira o de fábrica em silêncio)', () => {
    const { agentes: _agentes, ...legacy } = content
    expect(landingPublishSchema.safeParse({ conteudo: legacy }).success).toBe(false)
    expect(landingContentSchema.safeParse(legacy).success).toBe(false)
    const { garimpeiro: _garimpeiro, ...partial } = agentes
    expect(landingPublishSchema.safeParse({ conteudo: { ...content, agentes: partial } }).success).toBe(false)
    const { menu: _menu, ...noMenu } = agentes
    expect(landingPublishSchema.safeParse({ conteudo: { ...content, agentes: noMenu } }).success).toBe(false)
    expect(landingPublishSchema.parse({ conteudo: content }).conteudo.agentes).toEqual(agentes)
  })

  it('limites dos roteiros: mensagens 2–12, clientes 2–8, cenas 1–3, ações 1–5, candidatas 2–6', () => {
    const message = (i: number) => ({ id: `m${i}`, autor: 'cliente', texto: 'oi' })
    expect(errorsOf(demo('atendente', { contato: 'Ana', mensagens: [message(1)] }))).toEqual(['Mantenha ao menos 2 mensagem(ns)'])
    expect(errorsOf(demo('atendente', { contato: 'Ana', mensagens: Array.from({ length: 13 }, (_, i) => message(i)) }))).toEqual(['Use no máximo 12 mensagem(ns)'])
    expect(errorsOf(demo('atendente', { contato: 'Ana', mensagens: [message(1), { ...message(2), autor: 'robo' }] }))).toEqual(['Escolha quem envia'])
    const client = agentes.classificador.demonstracao.roteiro.clientes[0]!
    expect(errorsOf(demo('classificador', { clientes: Array.from({ length: 9 }, (_, i) => ({ ...client, id: `c${i}` })) }))).toEqual(['Use no máximo 8 cliente(s)'])
    const scene = agentes.assistente.demonstracao.roteiro.cenas[0]!
    expect(errorsOf(demo('assistente', { cenas: [] }))).toEqual(['Mantenha ao menos 1 cena(s)'])
    expect(errorsOf(demo('assistente', { cenas: [{ ...scene, acoes: [] }] }))).toEqual(['Mantenha ao menos 1 ação(ões)'])
    const script = agentes.garimpeiro.demonstracao.roteiro
    expect(errorsOf(demo('garimpeiro', { ...script, candidatas: script.candidatas.slice(0, 1) }))).toEqual(['Mantenha ao menos 2 candidata(s)'])
  })

  it('nota só de 0 a 100 e inteira; Garimpeiro exige ao menos uma candidata aprovada', () => {
    const roteiro = agentes.classificador.demonstracao.roteiro
    const scored = (nota: number) => demo('classificador', { clientes: roteiro.clientes.map((item, i) => (i === 0 ? { ...item, nota } : item)) })
    expect(errorsOf(scored(101))).toEqual(['A nota vai de 0 a 100'])
    expect(errorsOf(scored(-1))).toEqual(['A nota vai de 0 a 100'])
    expect(errorsOf(scored(50.5))).toEqual(['Use uma nota inteira'])
    expect(errorsOf(scored(0))).toEqual([])
    const script = agentes.garimpeiro.demonstracao.roteiro
    expect(errorsOf(demo('garimpeiro', { ...script, candidatas: script.candidatas.map((item) => ({ ...item, aprovada: false })) }))).toEqual(['Marque ao menos uma candidata como aprovada'])
  })

  it('menu Agentes: as 4 páginas na ordem, com o nome publicado e a aberta marcada; âncoras da página do agente', () => {
    const nav = landingAgentsNav({ ...agentes, menu: { rotulo: 'Nossos agentes' } }, 'classificador')
    expect(nav.label).toBe('Nossos agentes')
    expect(nav.links.map((link) => [link.href, link.current])).toEqual([
      ['/agente-atendente', false],
      ['/agente-classificador', true],
      ['/agente-assistente', false],
      ['/agente-garimpeiro', false],
    ])
    expect(agentPageNavItems(agentes.atendente).map((item) => item.href)).toEqual(['#demonstracao', '#como-funciona', '#recursos'])
  })
})

describe('destaque do botão Agentes (ZC-61)', () => {
  const highlight = (patch: Record<string, unknown>) => ({ ...content, destaqueAgentes: { ...content.destaqueAgentes, ...patch } })

  it('de fábrica: ligado, aura média no neon, 3 chamadas e para até fechar o navegador', () => {
    expect(content.destaqueAgentes).toEqual(DEFAULT_AGENTS_HIGHLIGHT)
    expect(DEFAULT_AGENTS_HIGHLIGHT).toEqual({ ativo: true, efeito: 'aura', intensidade: 'media', cor: 'neon', ritmo: 'normal', atrasoSegundos: 1, repeticao: 'chamada', pulsos: 3, aposAbrir: 'sessao', celular: true })
  })

  it('leitura do gravado: versão sem o bloco (publicada antes, como a 23) é válida e recebe o de fábrica; o gravado vale', () => {
    const { destaqueAgentes: _destaque, ...legacy } = content
    expect(storedLandingContentSchema.parse(legacy).destaqueAgentes).toEqual(DEFAULT_AGENTS_HIGHLIGHT)
    expect(storedLandingContentSchema.parse(highlight({ ativo: false })).destaqueAgentes.ativo).toBe(false)
  })

  it('publicação: sem o bloco é recusada (nunca vira o de fábrica em silêncio)', () => {
    const { destaqueAgentes: _destaque, ...legacy } = content
    expect(landingPublishSchema.safeParse({ conteudo: legacy }).success).toBe(false)
  })

  it('limites e opções fechadas, com mensagens em pt-BR', () => {
    expect(errorsOf(highlight({ atrasoSegundos: 0, pulsos: 10 }))).toEqual([])
    expect(errorsOf(highlight({ atrasoSegundos: 11 }))).toEqual(['Use de 0 a 10 segundos'])
    expect(errorsOf(highlight({ atrasoSegundos: -1 }))).toEqual(['Use de 0 a 10 segundos'])
    expect(errorsOf(highlight({ atrasoSegundos: 1.5 }))).toEqual(['Use um número inteiro de segundos'])
    expect(errorsOf(highlight({ pulsos: 0 }))).toEqual(['Use de 1 a 10 vezes'])
    expect(errorsOf(highlight({ pulsos: 11 }))).toEqual(['Use de 1 a 10 vezes'])
    expect(errorsOf(highlight({ efeito: 'faiscas' }))).toEqual(['Escolha um efeito'])
    expect(errorsOf(highlight({ cor: '#ff0000' }))).toEqual(['Escolha a cor'])
    expect(errorsOf(highlight({ extra: 1 }))).toHaveLength(1)
  })

  it('mudar o destaque conta como conteúdo novo', () => {
    expect(sameLandingContent(highlight({ efeito: 'anel' }), content)).toBe(false)
  })
})
