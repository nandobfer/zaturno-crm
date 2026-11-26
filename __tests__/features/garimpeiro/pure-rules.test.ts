import { describe, expect, it } from 'vitest'
import { inlineShortcut } from '@/features/garimpeiro/components/settings/inline/useInlineShortcuts'
import { pickBranchByAddress } from '@/features/garimpeiro/utils/branch-by-address'
import { projectTotal } from '@/features/garimpeiro/utils/criteria-projection'
import { missingToEnable, totalScore, type GarimpeiroRequirementState } from '@/features/garimpeiro/utils/requirements'
import { looksLikePlaceholder, normalizeWhatsapp, prospectKey, scoreCandidate } from '@/features/garimpeiro/utils/scoring'

const ready: GarimpeiroRequirementState = {
  global: true,
  plano: { available: true, reason: null },
  criteriosAtivos: 2,
  totalPossivel: 150,
  pontuacaoMinima: 80,
  colunaValida: true,
  colunaDestino: 'col-ia-garimpou',
  motorConfigurado: true,
}

describe('pré-requisitos para ligar o Agente Garimpeiro na empresa', () => {
  it('tudo pronto: nenhuma pendência', () => {
    expect(missingToEnable(ready)).toEqual([])
  })

  it('cada pendência aponta para o lugar certo (global, plano, critérios, mínima, coluna, motor)', () => {
    const items = missingToEnable({ ...ready, global: false, plano: { available: false, reason: 'Indisponível no plano' }, criteriosAtivos: 0, totalPossivel: 0, pontuacaoMinima: null, colunaDestino: null, colunaValida: false, motorConfigurado: false })
    expect(items.map((item) => [item.codigo, item.destino.aba, item.destino.campo])).toEqual([
      ['global', 'global', undefined],
      ['plano', 'global', 'plano'],
      ['criterio', 'empresa-alvo', 'criterios'],
      ['minima', 'empresa-alvo', 'pontuacaoMinima'],
      ['coluna', 'empresa-alvo', 'colunaDestino'],
      ['motor', 'global', 'motor'],
    ])
    expect(items[1]!.mensagem).toBe('Indisponível no plano')
  })

  it('mínima acima do total possível (critério arquivado) bloqueia; coluna excluída também', () => {
    expect(missingToEnable({ ...ready, totalPossivel: 70 }).map((item) => item.codigo)).toEqual(['minima'])
    expect(missingToEnable({ ...ready, colunaValida: false }).map((item) => item.mensagem)).toEqual(['A coluna de destino não existe mais ou deixou de ser de andamento: escolha outra'])
  })

  it('o total possível soma só os critérios ativos, sem teto de quantidade', () => {
    const many = Array.from({ length: 500 }, (_, index) => ({ peso: 2, arquivado: index % 2 === 1 }))
    expect(totalScore(many)).toBe(500)
  })
})

describe('filial do cliente garimpado pelo endereço', () => {
  const branches = [
    { id: 'poa', cidade: 'Porto Alegre', uf: 'RS', ativa: true },
    { id: 'caxias', cidade: 'Caxias do Sul', uf: 'RS', ativa: true },
    { id: 'sp', cidade: 'São Paulo', uf: 'SP', ativa: true },
    { id: 'cwb-inativa', cidade: 'Curitiba', uf: 'PR', ativa: false },
  ]

  it('primeiro a filial da mesma cidade (sem diferenciar acento e caixa)', () => {
    expect(pickBranchByAddress(branches, { cidade: 'porto alegre', uf: 'rs' })).toBe('poa')
    expect(pickBranchByAddress(branches, { cidade: 'SAO PAULO', uf: 'SP' })).toBe('sp')
  })

  it('sem filial na cidade: a única ativa da UF', () => {
    expect(pickBranchByAddress(branches, { cidade: 'Campinas', uf: 'SP' })).toBe('sp')
  })

  it('duas filiais na UF e nenhuma na cidade, inativa ou sem UF: sem filial', () => {
    expect(pickBranchByAddress(branches, { cidade: 'Pelotas', uf: 'RS' })).toBeNull()
    expect(pickBranchByAddress(branches, { cidade: 'Curitiba', uf: 'PR' })).toBeNull()
    expect(pickBranchByAddress(branches, { cidade: 'Porto Alegre', uf: '' })).toBeNull()
    expect(pickBranchByAddress([], { cidade: 'Porto Alegre', uf: 'RS' })).toBeNull()
  })
})

describe('pontuação da candidata', () => {
  const criterios = [
    { id: 'a', nome: 'Agência', peso: 90 },
    { id: 'b', nome: 'PME', peso: 80 },
    { id: 'c', nome: 'Recompra', peso: 60 },
  ]
  const modelo = [
    { criterioId: 'a', atende: true, justificativa: 'Agência de tráfego' },
    { criterioId: 'b', atende: false, justificativa: '' },
    { criterioId: 'c', atende: true, justificativa: 'Distribuidora' },
  ]

  it('sem o JEV, o modelo pontua tudo (soma dos pesos atendidos)', () => {
    const out = scoreCandidate(criterios, modelo, null)
    expect(out.total).toBe(150)
    expect(out.pontuacao.every((item) => item.fonte === 'modelo')).toBe(true)
  })

  it('com o JEV, a resposta segura vale; incerto ou falha cai no modelo naquele critério', () => {
    const jev = new Map([
      ['a', 'nao' as const],
      ['b', 'sim' as const],
      ['c', 'incerto' as const],
    ])
    const out = scoreCandidate(criterios, modelo, jev)
    expect(out.pontuacao.map((item) => [item.criterioId, item.atende, item.fonte])).toEqual([
      ['a', false, 'jev'],
      ['b', true, 'jev'],
      ['c', true, 'modelo'],
    ])
    expect(out.total).toBe(140)
    expect(scoreCandidate(criterios, modelo, new Map([['a', 'falha' as const]])).pontuacao[0]).toMatchObject({ atende: true, fonte: 'modelo' })
  })

  it('chave da candidata pelo domínio (sem www) e, sem site, pelo nome normalizado', () => {
    expect(prospectKey('Agência X', 'https://www.agenciax.com.br/contato')).toBe('site:agenciax.com.br')
    expect(prospectKey('Agência X', 'agenciax.com.br')).toBe('site:agenciax.com.br')
    expect(prospectKey('Agência  X Ltda.', null)).toBe('nome:agencia x ltda')
  })

  it('WhatsApp brasileiro com DDD e números de exemplo recusados', () => {
    expect(normalizeWhatsapp('(51) 99876-5432')).toBe('5551998765432')
    expect(normalizeWhatsapp('+55 51 99876-5432')).toBe('5551998765432')
    expect(normalizeWhatsapp('1234')).toBeNull()
    expect(looksLikePlaceholder('5511988880000')).toBe(true)
    expect(looksLikePlaceholder('5511999999999')).toBe(true)
    expect(looksLikePlaceholder('5551998765432')).toBe(true)
    expect(looksLikePlaceholder('5551996321478')).toBe(false)
  })
})

describe('total possível projetado no formulário de critério (ZC-52)', () => {
  it('criar soma o peso digitado; editar troca o peso atual pelo digitado; mostra a fatia do total', () => {
    expect(projectTotal({ total: 120, original: null, peso: 30 })).toEqual({ projetado: 150, percentual: 20 })
    expect(projectTotal({ total: 120, original: { peso: 40, arquivado: false }, peso: 10 })).toEqual({ projetado: 90, percentual: 11 })
  })

  it('critério arquivado não soma; peso inválido conta 0; total 0 não tem fatia', () => {
    expect(projectTotal({ total: 120, original: { peso: 40, arquivado: true }, peso: 99 })).toEqual({ projetado: 120, percentual: null })
    expect(projectTotal({ total: 120, original: null, peso: Number.NaN })).toEqual({ projetado: 120, percentual: null })
    expect(projectTotal({ total: 120, original: null, peso: 2.5 })).toEqual({ projetado: 120, percentual: null })
    expect(projectTotal({ total: 40, original: { peso: 40, arquivado: false }, peso: 0 })).toEqual({ projetado: 0, percentual: null })
  })
})

describe('atalhos do formulário inline (ZC-52)', () => {
  const key = (over: Partial<{ key: string; ctrlKey: boolean; metaKey: boolean; altKey: boolean; shiftKey: boolean }>) => ({ key: '', ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, ...over })
  it('Ctrl/Cmd+Enter salva, Esc cancela, Enter sozinho não faz nada', () => {
    expect(inlineShortcut(key({ key: 'Enter', ctrlKey: true }))).toBe('submit')
    expect(inlineShortcut(key({ key: 'Enter', metaKey: true }))).toBe('submit')
    expect(inlineShortcut(key({ key: 'Escape' }))).toBe('cancel')
    expect(inlineShortcut(key({ key: 'Enter' }))).toBeNull()
    expect(inlineShortcut(key({ key: 'a', ctrlKey: true }))).toBeNull()
  })
})
