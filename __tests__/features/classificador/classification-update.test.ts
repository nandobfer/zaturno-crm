import { describe, expect, it, vi } from 'vitest'
import { Types } from 'mongoose'

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/logger', () => ({ loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }) }))

import { classificationUpdate } from '@/features/classificador/services/classification-service'
import type { ClientClassification } from '@/features/classificador/engine/classify-base'
import type { StoredClassification } from '@/features/classificador/services/base-data'

const NOW = new Date('2026-10-27T10:00:00Z')
const OURO = 'aaaaaaaaaaaaaaaaaaaaaaa1'
const next: ClientClassification = {
  nota: 72,
  sinais: { recencia: 90, frequencia: 60, valor: 75, variedade: 40, resposta: 0 },
  classeId: OURO,
  classeNotaMin: 70,
  recompra: 'momento',
  proximaCompraEm: new Date('2026-12-30T12:00:00Z'),
}
const stored: StoredClassification = { classeId: OURO, nota: 60, recompra: 'aguardando', proximaCompraEm: null, classeNotaMin: 70, sinais: null }

describe('Classificação — gravação do cliente', () => {
  it('sem classificação anterior (classificador nulo, como nos clientes novos): grava o objeto inteiro, nunca "classificador.x"', () => {
    const $set = classificationUpdate(null, next, NOW)
    // Gravar "classificador.classeId" dentro de {classificador: null} falha no MongoDB ("Cannot create field 'classeId'…").
    expect(Object.keys($set)).toEqual(['classificador'])
    expect($set.classificador).toEqual({
      nota: 72,
      sinais: next.sinais,
      classeId: new Types.ObjectId(OURO),
      classeNotaMin: 70,
      recompra: 'momento',
      proximaCompraEm: next.proximaCompraEm,
      classificadoEm: NOW,
      mudanca: null,
    })
  })

  it('cliente novo sem nota (sem fatos de 12 meses) também recebe o objeto inteiro, com "Sem classe"', () => {
    const $set = classificationUpdate(null, { nota: null, sinais: null, classeId: null, classeNotaMin: -1, recompra: 'sem_ciclo', proximaCompraEm: null }, NOW)
    expect($set).toEqual({ classificador: { nota: null, sinais: null, classeId: null, classeNotaMin: -1, recompra: 'sem_ciclo', proximaCompraEm: null, classificadoEm: NOW, mudanca: null } })
  })

  it('cliente já classificado: grava campo a campo e preserva a última mudança de classe', () => {
    const $set = classificationUpdate(stored, next, NOW)
    expect($set).not.toHaveProperty('classificador')
    expect($set).not.toHaveProperty(['classificador.mudanca'])
    expect($set).toMatchObject({ 'classificador.nota': 72, 'classificador.recompra': 'momento', 'classificador.classificadoEm': NOW })
  })

  it('mudança de classe grava o aviso "Era … até …"', () => {
    const mudanca = { deId: new Types.ObjectId('aaaaaaaaaaaaaaaaaaaaaaa2'), deNome: 'Prata', deCor: 'cinza', em: NOW }
    expect(classificationUpdate(stored, next, NOW, mudanca)).toMatchObject({ 'classificador.mudanca': mudanca })
  })
})
