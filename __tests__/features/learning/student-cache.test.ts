import { describe, expect, it } from 'vitest'
import { applyProgressToCache, withCompletion, withPosition, withServerProgress } from '@/features/learning/utils/student-cache'
import { makeCatalog, makeLessonDetail, makeStudentCourse, makeStudentLesson, progressOf } from '../../helpers/learning-student-fixtures'

const course = () => makeStudentCourse({ id: 'c1', slug: 'vendas' }, [makeStudentLesson({ id: 'a1' }), makeStudentLesson({ id: 'a2', progresso: progressOf({ maisAdianteSegundos: 9 }) })])

describe('resposta otimista no cache dos alunos', () => {
  it('atualiza a aula no catálogo, no curso e na aula, e só ela', () => {
    const patch = withCompletion(true)
    const catalog = applyProgressToCache(makeCatalog([course()]), 'a1', patch) as ReturnType<typeof makeCatalog>
    expect(catalog.cursos[0]!.aulas[0]!.progresso).toMatchObject({ concluida: true, maisAdianteSegundos: 0 })
    expect(catalog.cursos[0]!.aulas[1]!.progresso).toEqual(progressOf({ maisAdianteSegundos: 9 }))

    const single = applyProgressToCache(course(), 'a2', patch) as ReturnType<typeof course>
    expect(single.aulas[1]!.progresso).toMatchObject({ concluida: true, maisAdianteSegundos: 9 })
    expect(single.aulas[0]!.progresso).toBeNull()

    const detail = applyProgressToCache(makeLessonDetail(course(), 'a1'), 'a1', patch) as ReturnType<typeof makeLessonDetail>
    expect(detail.aula.progresso?.concluida).toBe(true)
    expect(detail.curso.aulas[0]!.progresso?.concluida).toBe(true)
  })

  it('desmarcar limpa a data e mantém o que já foi assistido; o valor do servidor substitui o otimista', () => {
    const done = progressOf({ concluida: true, concluidaEm: '2026-11-05T10:00:00.000Z', maisAdianteSegundos: 95 })
    const [aula] = (applyProgressToCache(course(), 'a1', () => done) as ReturnType<typeof course>).aulas
    const undone = withCompletion(false)(aula!.progresso)
    expect(undone).toMatchObject({ concluida: false, concluidaEm: null, maisAdianteSegundos: 95 })
    expect(withServerProgress(progressOf({ concluida: true }))(null)).toMatchObject({ concluida: true })
  })

  it('dados de outro formato (lista de concluídas, início) passam intactos', () => {
    const list = [{ aulaId: 'a1' }]
    expect(applyProgressToCache(list, 'a1', withCompletion(true))).toBe(list)
    const home = { continuar: null, numeros: {} }
    expect(applyProgressToCache(home, 'a1', withCompletion(true))).toBe(home)
    expect(applyProgressToCache(undefined, 'a1', withCompletion(true))).toBeUndefined()
  })

  it('aula de outro curso não mexe no curso', () => {
    const original = course()
    const result = applyProgressToCache(original, 'outra', withCompletion(true))
    expect(result).toBe(original)
  })

  it('guardar a posição não mexe na conclusão e o ponto mais adiante só cresce', () => {
    const concluded = progressOf({ concluida: true, concluidaEm: '2026-11-05T10:00:00.000Z', maisAdianteSegundos: 95, posicaoSegundos: 95 })
    expect(withPosition(10, 20)(concluded)).toMatchObject({ concluida: true, concluidaEm: '2026-11-05T10:00:00.000Z', posicaoSegundos: 10, maisAdianteSegundos: 95 })
    expect(withPosition(42, 42)(null)).toMatchObject({ concluida: false, posicaoSegundos: 42, maisAdianteSegundos: 42 })
    expect(withPosition(42, 42)(null).atualizadoEm).not.toBeNull()
  })
})
