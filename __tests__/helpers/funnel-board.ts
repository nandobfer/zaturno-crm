import { vi } from 'vitest'

/**
 * Mock do quadro configurável do funil (ZC-29) para os testes que NÃO exercitam a configuração:
 * devolve o quadro de fábrica, sem banco, e valida as chaves como o serviço real.
 *
 * Uso (o `vi.mock` é içado, então a fábrica importa este helper dinamicamente):
 *   vi.mock('@/features/funnel/services/funnel-board-service', async () => (await import('<caminho>/helpers/funnel-board')).funnelBoardServiceMock())
 */
export async function funnelBoardServiceMock() {
  const { DEFAULT_FUNNEL_BOARD, columnOf, creatableColumns } = await import('@/features/funnel/board')
  const { DomainError } = await import('@/lib/auth/company-route')
  const board = DEFAULT_FUNNEL_BOARD
  return {
    ensureFunnelBoard: vi.fn(async () => {}),
    getFunnelBoard: vi.fn(async () => board),
    assertStage: vi.fn((current: typeof board, key: string) => columnOf(current, key) ?? (() => { throw new DomainError(400, `A etapa "${key}" não existe no funil desta empresa.`, 'COLUMN_NOT_FOUND') })()),
    assertCreatableStage: vi.fn((current: typeof board, key: string) => {
      const column = columnOf(current, key)
      if (!column) throw new DomainError(400, `A etapa "${key}" não existe no funil desta empresa.`, 'COLUMN_NOT_FOUND')
      if (column.tipo !== 'andamento' || !creatableColumns(current).some((item) => item.key === key)) {
        throw new DomainError(400, `Leads não podem ser criados em ${column.nome}.`, 'COLUMN_NOT_CREATABLE')
      }
      return column
    }),
    createFunnelColumn: vi.fn(async () => board),
    updateFunnelColumn: vi.fn(async () => board),
    deleteFunnelColumn: vi.fn(async () => board),
    reorderFunnelColumns: vi.fn(async () => board),
    updateFunnelAutomations: vi.fn(async () => board),
    restoreFunnelBoard: vi.fn(async () => board),
  }
}
