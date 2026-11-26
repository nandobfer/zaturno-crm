import { describe, expect, it } from 'vitest'
import { convertLegacyPlan, legacyBenefitFeature, pickLegacyDefault } from '@/features/plans/utils/legacy'

const legacy = (nome: string, preco: number, beneficios: string[]) => ({ id: nome.toLowerCase(), nome, publico: '', preco, periodo: 'mensal', beneficios, destaque: false, ativo: true })

describe('conversão dos planos antigos (ZC-12)', () => {
  it('benefícios numéricos viram feature + valor tirado do texto, com o rótulo original', () => {
    const { plan } = convertLegacyPlan(
      legacy('Terra', 50, [
        '4 usuários incluídos e perfis de acesso',
        'Até 1.500 clientes cadastrados',
        'Agente Vendedor: até 5 conversas atendidas por mês',
        'Agente Vendedor: até 2 conversas por dia',
        'Até 30 cotações por mês',
        'Até 4 campanhas por mês',
        'Até 2.000 destinatários de campanhas por mês',
        'Até 3 filiais',
        'Vaga adicional: R$ 30 por usuário/mês',
      ]),
    )
    expect(plan.beneficios).toEqual([
      { rotulo: '4 usuários incluídos e perfis de acesso', feature: 'usuarios', valor: 4 },
      { rotulo: 'Até 1.500 clientes cadastrados', feature: 'clientes', valor: 1500 },
      { rotulo: 'Agente Vendedor: até 5 conversas atendidas por mês', feature: 'agente_conversas_mes', valor: 5 },
      { rotulo: 'Agente Vendedor: até 2 conversas por dia', feature: 'agente_conversas_dia', valor: 2 },
      { rotulo: 'Até 30 cotações por mês', feature: 'cotacoes_mes', valor: 30 },
      { rotulo: 'Até 4 campanhas por mês', feature: 'campanhas_mes', valor: 4 },
      { rotulo: 'Até 2.000 destinatários de campanhas por mês', feature: 'destinatarios_mes', valor: 2000 },
      { rotulo: 'Até 3 filiais', feature: 'filiais', valor: 3 },
      { rotulo: 'Vaga adicional: R$ 30 por usuário/mês', feature: 'vaga_adicional', valor: 30 },
    ])
  })

  it('módulos (sempre ativos para todos) saem; texto sem feature sai e fica registrado; "ilimitado" vira null', () => {
    const result = convertLegacyPlan(legacy('Sol', 500, ['CRM completo', 'Tarefas e Agenda', 'Classificador', 'Suporte prioritário', 'Clientes ilimitados']))
    expect(result.modulosRemovidos).toEqual(['CRM completo', 'Tarefas e Agenda', 'Classificador'])
    expect(result.naoReconhecidos).toEqual(['Suporte prioritário'])
    expect(result.plan.beneficios).toEqual([{ rotulo: 'Clientes ilimitados', feature: 'clientes', valor: null }])
  })

  it('preço anual com 10% de desconto e o Lua como padrão', () => {
    expect(convertLegacyPlan(legacy('Lua', 0, [])).plan).toMatchObject({ precoMensal: 0, precoAnualMensal: 0, precoAnualTotal: 0 })
    expect(convertLegacyPlan(legacy('Terra', 50, [])).plan).toMatchObject({ precoMensal: 50, precoAnualMensal: 45, precoAnualTotal: 540 })
    expect(convertLegacyPlan(legacy('Saturno', 100, [])).plan).toMatchObject({ precoAnualMensal: 90, precoAnualTotal: 1080 })
    expect(convertLegacyPlan(legacy('Sol', 500, [])).plan).toMatchObject({ precoAnualMensal: 450, precoAnualTotal: 5400 })
    const plans = ['Terra', 'Lua', 'Sol'].map((nome, i) => ({ id: nome, nome, ativo: true, precoMensal: i * 10 }))
    expect(pickLegacyDefault(plans)).toBe('Lua')
    expect(pickLegacyDefault([{ id: 'x', nome: 'X', ativo: true, precoMensal: 9 }, { id: 'y', nome: 'Y', ativo: true, precoMensal: 1 }])).toBe('y')
  })

  it('reconhece a feature pelo texto (destinatários antes de campanhas)', () => {
    expect(legacyBenefitFeature('Até 500 destinatários de campanhas por mês')).toBe('destinatarios_mes')
    expect(legacyBenefitFeature('Atendimento pelo WhatsApp')).toBeNull()
  })
})
