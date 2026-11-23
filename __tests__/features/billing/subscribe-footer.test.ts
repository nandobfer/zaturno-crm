import { describe, expect, it } from 'vitest'
import { pricedCycles, subscribeFooterState, subscribeIntentFor, type SubscribeFooterInput } from '@/features/billing/utils/subscribe-footer'
import { subscribeHref } from '@/features/landing/utils/landing-cta'

const base: SubscribeFooterInput = { disponivel: true, ciclosComPreco: ['mensal', 'anual'], visitante: false, podeGerenciar: true, emVigor: false, vagasCompradas: false }
const state = (over: Partial<SubscribeFooterInput>) => subscribeFooterState({ ...base, ...over })

describe('rodapé do card de plano (ZC-23, tabela do §5)', () => {
  it('gateway "Nenhum" ou não configurado: sem controle e sem selo', () => {
    expect(state({ disponivel: false })).toBe('nenhum')
    expect(state({ disponivel: false, visitante: true })).toBe('nenhum')
  })

  it('plano grátis (preço 0 nos dois ciclos): sem controle para todos', () => {
    expect(state({ ciclosComPreco: [] })).toBe('nenhum')
    expect(state({ ciclosComPreco: [], visitante: true })).toBe('nenhum')
    expect(pricedCycles({ precoMensal: 0, precoAnualTotal: 0 })).toEqual([])
    expect(pricedCycles({ precoMensal: 50, precoAnualTotal: 0 })).toEqual(['mensal'])
  })

  it('visitante: botão (escolha do ciclo → entrada/cadastro → /assinar)', () => {
    expect(state({ visitante: true, podeGerenciar: false })).toBe('assinar')
    expect(subscribeHref({ signedIn: false, signupOpen: true }, 'terra', 'anual')).toBe(`/sign-up?callbackUrl=${encodeURIComponent('/assinar?plano=terra&ciclo=anual')}`)
    expect(subscribeHref({ signedIn: false, signupOpen: false }, 'terra', 'mensal')).toBe(`/sign-in?callbackUrl=${encodeURIComponent('/assinar?plano=terra&ciclo=mensal')}`)
    expect(subscribeHref({ signedIn: true, signupOpen: true }, 'terra', 'mensal')).toBe('/assinar?plano=terra&ciclo=mensal')
  })

  it('logado sem permissão (nem company_plan.manage nem D24): card informativo', () => {
    expect(state({ podeGerenciar: false })).toBe('informativo')
  })

  it('plano em vigor (inclusive o padrão pago sem assinatura, D18): "Plano atual", com "Gerenciar vagas" quando há vagas', () => {
    expect(state({ emVigor: true })).toBe('plano_atual')
    expect(state({ emVigor: true, disponivel: false })).toBe('plano_atual')
    expect(state({ emVigor: true, vagasCompradas: true })).toBe('plano_atual_vagas')
  })

  it('outro plano pago com permissão (inclusive quem criou a empresa, D24): botão', () => {
    expect(state({})).toBe('assinar')
  })

  it('o clique: sem assinatura → checkout; mesmo ciclo → troca (§8.3); outro ciclo → troca de ciclo (§8.4)', () => {
    expect(subscribeIntentFor(null, 'mensal')).toBe('checkout')
    expect(subscribeIntentFor({ ciclo: 'mensal' }, 'mensal')).toBe('trocar_mesmo_ciclo')
    expect(subscribeIntentFor({ ciclo: 'mensal' }, 'anual')).toBe('trocar_ciclo')
  })
})
