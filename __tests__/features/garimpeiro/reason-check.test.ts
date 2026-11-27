import { describe, expect, it } from 'vitest'
import { bandThresholds, decideReasons, firstJevHit, type ReasonEvaluation } from '@/features/garimpeiro/utils/reason-check'
import type { JevVerdict } from '@/features/garimpeiro/utils/scoring'

const KOMMO = { id: 'r1', texto: 'Agência parceira de CRM concorrente (ex.: Kommo)' }
const CRM = { id: 'r2', texto: 'Empresa é um CRM ou fornece CRM próprio' }
const MOTIVOS = [KOMMO, CRM]
const evalOf = (r1: ReasonEvaluation['encaixa'], r2: ReasonEvaluation['encaixa']): ReasonEvaluation[] => [
  { motivoId: 'r1', encaixa: r1, justificativa: r1 === 'sim' ? 'Selo parceiro oficial Kommo no rodapé' : 'Sem parceria' },
  { motivoId: 'r2', encaixa: r2, justificativa: 'Não vende CRM' },
]
const jev = (entries: Record<string, JevVerdict>) => new Map(Object.entries(entries))

describe('conferência dos motivos de desqualificação (ZC-66)', () => {
  it('motivo sem resposta ou id desconhecido é recusado', () => {
    expect(decideReasons(MOTIVOS, [evalOf('nao', 'nao')[0]!], null)).toEqual({ tipo: 'incompleta', faltando: ['r2'], desconhecidos: [] })
    expect(decideReasons(MOTIVOS, [...evalOf('nao', 'nao'), { motivoId: 'inventado', encaixa: 'nao', justificativa: '' }], null)).toEqual({ tipo: 'incompleta', faltando: [], desconhecidos: ['inventado'] })
  })

  it('"sim" do agente barra, com o motivo e a justificativa', () => {
    expect(decideReasons(MOTIVOS, evalOf('sim', 'nao'), null)).toEqual({ tipo: 'barrada', motivoId: 'r1', texto: KOMMO.texto, fonte: 'modelo', justificativa: 'Selo parceiro oficial Kommo no rodapé' })
  })

  it('"sim" seguro do JEV barra mesmo com "não" do agente', () => {
    expect(decideReasons(MOTIVOS, evalOf('nao', 'nao'), jev({ r1: 'sim', r2: 'nao' }))).toMatchObject({ tipo: 'barrada', motivoId: 'r1', fonte: 'jev' })
  })

  it('"não" do JEV não desfaz o "sim" do agente', () => {
    expect(decideReasons(MOTIVOS, evalOf('sim', 'nao'), jev({ r1: 'nao', r2: 'nao' }))).toMatchObject({ tipo: 'barrada', motivoId: 'r1', fonte: 'modelo' })
  })

  it('JEV incerto, falho ou fora do ar mantém a resposta do agente', () => {
    expect(decideReasons(MOTIVOS, evalOf('nao', 'nao'), jev({ r1: 'incerto', r2: 'falha' }))).toEqual({ tipo: 'liberada' })
    expect(decideReasons(MOTIVOS, evalOf('nao', 'nao'), null)).toEqual({ tipo: 'liberada' })
  })

  it('"indeterminado" não libera', () => {
    expect(decideReasons(MOTIVOS, evalOf('indeterminado', 'nao'), jev({ r1: 'incerto', r2: 'nao' }))).toEqual({ tipo: 'indeterminada', motivos: [KOMMO] })
  })

  it('a conferência final do cadastro barra só pelo "sim" do JEV, e o limiar da tela vira fração', () => {
    expect(firstJevHit(MOTIVOS, jev({ r1: 'incerto', r2: 'sim' }))).toEqual(CRM)
    expect(firstJevHit(MOTIVOS, null)).toBeNull()
    expect(bandThresholds({ nao: 25, sim: 85 })).toEqual({ nao: 0.25, sim: 0.85 })
  })
})
