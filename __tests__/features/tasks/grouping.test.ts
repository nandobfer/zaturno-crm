import { describe, expect, it } from 'vitest'
import { taskListRows } from '@/features/tasks/utils/grouping'
import type { TaskDto } from '@/features/tasks/types'

const task = (id: string, status: TaskDto['status'], prazo = '2026-10-22') => ({ id, titulo: id, status, prazo }) as TaskDto
const shape = (rows: ReturnType<typeof taskListRows>) => rows.map((row) => (row.kind === 'divider' ? `# ${row.grupo} ${row.total}` : row.task.id))

describe('taskListRows (ZC-40)', () => {
  it('agrupa na ordem Atrasadas › Pendentes › Concluídas › Canceladas, com o divisor e o total do filtro inteiro', () => {
    const items = [task('c1', 'cancelada'), task('p2', 'aberta', '2026-10-25'), task('d1', 'concluida'), task('a1', 'atrasada', '2026-10-10'), task('p1', 'aberta', '2026-10-21')]
    const rows = taskListRows(items, true, { atrasada: 4, aberta: 2, concluida: 9, cancelada: 1 })
    expect(shape(rows)).toEqual(['# atrasada 4', 'a1', '# aberta 2', 'p1', 'p2', '# concluida 9', 'd1', '# cancelada 1', 'c1'])
  })

  it('sem agrupar não há divisores, e grupo ausente não ganha divisor', () => {
    const items = [task('d1', 'concluida'), task('d2', 'concluida')]
    expect(shape(taskListRows(items, false))).toEqual(['d1', 'd2'])
    expect(shape(taskListRows(items, true, { atrasada: 0, aberta: 0, concluida: 2, cancelada: 0 }))).toEqual(['# concluida 2', 'd1', 'd2'])
  })

  it('a tarefa reaberta (resposta otimista) vai para o grupo dela, pelo prazo', () => {
    const items = [task('p1', 'aberta', '2026-10-21'), task('p3', 'aberta', '2026-10-30'), task('d1', 'concluida'), task('x', 'aberta', '2026-10-25')]
    expect(shape(taskListRows(items, true))).toEqual(['# aberta 3', 'p1', 'x', 'p3', '# concluida 1', 'd1'])
  })
})
