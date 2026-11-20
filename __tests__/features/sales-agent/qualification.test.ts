import { describe, expect, it } from 'vitest'
import { mergeQualification, normalizeQualifiedInfo, qualificationLine, scriptLabel } from '@/features/sales-agent/utils/qualification'

const roteiro = [
  { id: 'q-medida', informacao: 'Medida completa do pneu (ex.: 295/80 R22.5), que pode ser lida na lateral do pneu atual' },
  { id: 'q-qtd', informacao: 'Quantidade de pneus' },
]

const info = (informacao: string, valor: string, extra: Partial<{ perguntaId: string | null; origem: 'texto' | 'audio' | 'foto'; confirmada: boolean }> = {}) => ({
  perguntaId: null,
  informacao,
  valor,
  origem: 'texto' as const,
  confirmada: true,
  ...extra,
})

describe('informações qualificadas do agente', () => {
  it('tira do rótulo o valor repetido', () => {
    expect(normalizeQualifiedInfo(info('Cidade e UF de entrega: Pato Branco/PR', 'Pato Branco/PR'))).toMatchObject({ informacao: 'Cidade e UF de entrega', valor: 'Pato Branco/PR', confirmada: true })
    expect(normalizeQualifiedInfo(info('Quantidade de pneus: 4', '4'))).toMatchObject({ informacao: 'Quantidade de pneus', valor: '4' })
  })

  it('mantém o número que faz parte do rótulo', () => {
    expect(normalizeQualifiedInfo(info('Veículo 4x4', 'Hilux')).informacao).toBe('Veículo 4x4')
  })

  it('"a confirmar" no rótulo ou no valor vira confirmada=false', () => {
    expect(normalizeQualifiedInfo(info('uso a confirmar', 'Caminhonete Hilux 2020'))).toMatchObject({ informacao: 'Uso', valor: 'Caminhonete Hilux 2020', confirmada: false })
    expect(normalizeQualifiedInfo(info('Uso', 'Caminhonete Hilux 2020 (a confirmar)'))).toMatchObject({ valor: 'Caminhonete Hilux 2020', confirmada: false })
  })

  it('rótulo vazio usa o da pergunta do roteiro, curto', () => {
    expect(normalizeQualifiedInfo(info('265/65 R17', '265/65 R17', { perguntaId: 'q-medida' }), roteiro).informacao).toBe('Medida completa do pneu')
    expect(scriptLabel(roteiro[0]!.informacao)).toBe('Medida completa do pneu')
  })

  it('linha do resumo: "rótulo: valor" e "· a confirmar" depois do valor', () => {
    expect(qualificationLine(info('Quantidade de pneus', '4'))).toBe('Quantidade de pneus: 4')
    expect(qualificationLine(info('uso a confirmar', 'Caminhonete Hilux 2020'))).toBe('Uso: Caminhonete Hilux 2020 · a confirmar')
  })

  it('o turno atualiza a mesma pergunta (pelo id ou pelo rótulo) e confirma texto; foto só com o cliente', () => {
    const current = [info('Quantidade de pneus', '2', { perguntaId: 'q-qtd' })]
    const merged = mergeQualification(current, [info('Quantidade de pneus: 4', '4', { perguntaId: 'q-qtd' }), info('Medida', '265/65 R17', { origem: 'foto', confirmada: false })], roteiro)
    expect(merged).toHaveLength(2)
    expect(merged[0]).toMatchObject({ informacao: 'Quantidade de pneus', valor: '4', confirmada: true })
    expect(merged[1]).toMatchObject({ informacao: 'Medida', origem: 'foto', confirmada: false })
    expect(mergeQualification(merged, [info('medida', '265/65 R17')])[1]).toMatchObject({ valor: '265/65 R17', confirmada: true })
  })
})
