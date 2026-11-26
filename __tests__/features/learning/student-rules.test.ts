import { describe, expect, it } from 'vitest'
import {
  clampSeconds,
  completedEmptyAction,
  coursePercent,
  courseCta,
  courseState,
  crossedAutoComplete,
  homeStats,
  lessonState,
  lessonWatchedPercent,
  pickContinue,
  pickStartHere,
  resumePosition,
  shouldAutoComplete,
  watchedMinutes,
  type CourseLike,
  type LessonWithTitles,
  type ProgressLike,
} from '@/features/learning/utils/student-progress'
import { courseStatsLine, ofCoursesLabel, ofLessonsLabel, ofMinutesLabel } from '@/features/learning/utils/student-labels'
import { buildHelpHref, safeReturnPath, screenByHref, screenForCompanyPath } from '@/features/learning/utils/help-origin'
import { searchStudentCatalog } from '@/features/learning/utils/student-search'
import type { StudentCourseDto, StudentLessonDto } from '@/features/learning/student-types'

const progress = (data: Partial<ProgressLike> = {}): ProgressLike => ({ posicaoSegundos: 0, maisAdianteSegundos: 0, concluida: false, ...data })

let counter = 0
const lesson = (duracaoSegundos: number, p: ProgressLike | null = null, extra: Partial<LessonWithTitles> = {}): LessonWithTitles => ({
  id: `a${++counter}`,
  duracaoSegundos,
  progresso: p,
  cursoSlug: 'curso',
  cursoTitulo: 'Curso',
  titulo: `Aula ${counter}`,
  capaUrl: null,
  ...extra,
})
const course = (aulas: LessonWithTitles[], boasVindas = false, id = `c${++counter}`): CourseLike<LessonWithTitles> => ({ id, boasVindas, aulas })

describe('situação da aula', () => {
  it('sem registro ou sem parte assistida é "não iniciada"', () => {
    expect(lessonState(null)).toBe('nao_iniciada')
    expect(lessonState(progress())).toBe('nao_iniciada')
  })
  it('alguma parte assistida é "em andamento" e concluída vence tudo', () => {
    expect(lessonState(progress({ maisAdianteSegundos: 3 }))).toBe('em_andamento')
    expect(lessonState(progress({ posicaoSegundos: 3 }))).toBe('em_andamento')
    expect(lessonState(progress({ concluida: true }))).toBe('concluida')
  })
})

describe('percentual do curso', () => {
  it('arredonda para baixo e nunca passa de 99% até todas estarem concluídas', () => {
    const lessons = [lesson(100, progress({ maisAdianteSegundos: 89 })), lesson(100, progress({ maisAdianteSegundos: 100 }))]
    expect(coursePercent(lessons)).toBe(94) // (89 + 100) / 200 = 94,5
    expect(coursePercent([lesson(100, progress({ maisAdianteSegundos: 100 }))])).toBe(99) // assistiu tudo, mas sem concluir
    expect(coursePercent([lesson(100, progress({ concluida: true })), lesson(100, progress({ maisAdianteSegundos: 100 }))])).toBe(99)
  })
  it('100% só com todas as aulas concluídas', () => {
    expect(coursePercent([lesson(100, progress({ concluida: true })), lesson(60, progress({ concluida: true }))])).toBe(100)
  })
  it('curso sem aulas ou sem duração conhecida fica em 0', () => {
    expect(coursePercent([])).toBe(0)
    expect(coursePercent([lesson(0, progress({ maisAdianteSegundos: 50 }))])).toBe(0)
  })
  it('aula concluída conta inteira no percentual', () => {
    expect(coursePercent([lesson(100, progress({ concluida: true, maisAdianteSegundos: 5 })), lesson(100)])).toBe(50)
  })
})

describe('minutos assistidos e números do início', () => {
  it('aula concluída conta inteira, as demais até o ponto mais adiante, em minutos inteiros para baixo', () => {
    const courses = [
      course([lesson(150, progress({ concluida: true })), lesson(600, progress({ maisAdianteSegundos: 119 })), lesson(600, progress({ maisAdianteSegundos: 9999 }))]),
    ]
    // 150 + 119 + 600 (limitado à duração) = 869 s → 14 min
    expect(watchedMinutes(courses)).toBe(14)
  })
  it('conta aulas concluídas, cursos concluídos e minutos', () => {
    const courses = [
      course([lesson(60, progress({ concluida: true })), lesson(60, progress({ concluida: true }))]),
      course([lesson(120, progress({ concluida: true })), lesson(60)]),
      course([]),
    ]
    expect(homeStats(courses)).toEqual({ aulasConcluidas: 3, cursosConcluidos: 1, minutosAssistidos: 4, aulasTotal: 4, cursosTotal: 3, minutosTotal: 5 })
  })
  it('totais: aula com duração 0 não entra nos minutos e menos de 1 minuto vira 0', () => {
    expect(homeStats([course([lesson(0), lesson(120)])]).minutosTotal).toBe(2)
    expect(homeStats([course([lesson(59), lesson(0)])])).toMatchObject({ aulasTotal: 2, cursosTotal: 1, minutosTotal: 0 })
  })
  it('cursos liberados sem aulas: "de 0 aulas" e os minutos zerados', () => {
    expect(homeStats([course([])])).toEqual({ aulasConcluidas: 0, cursosConcluidos: 0, minutosAssistidos: 0, aulasTotal: 0, cursosTotal: 1, minutosTotal: 0 })
  })
})

describe('percentual assistido da aula', () => {
  it('arredonda para baixo sobre o ponto mais adiante (40 de 66 s = 60%)', () => {
    expect(lessonWatchedPercent(lesson(66, progress({ maisAdianteSegundos: 40 })))).toBe(60)
  })
  it('nunca passa de 99% sem concluir, mesmo assistindo tudo', () => {
    expect(lessonWatchedPercent(lesson(66, progress({ maisAdianteSegundos: 65.9 })))).toBe(99)
    expect(lessonWatchedPercent(lesson(66, progress({ maisAdianteSegundos: 9999 })))).toBe(99)
  })
  it('duração 0, sem progresso ou ponto negativo ficam em 0; concluída é 100', () => {
    expect(lessonWatchedPercent(lesson(0, progress({ maisAdianteSegundos: 30 })))).toBe(0)
    expect(lessonWatchedPercent(lesson(66))).toBe(0)
    expect(lessonWatchedPercent(lesson(66, progress({ maisAdianteSegundos: -5 })))).toBe(0)
    expect(lessonWatchedPercent(lesson(66, progress({ concluida: true })))).toBe(100)
  })
  it('a referência de "Continue de onde parou" traz o percentual', () => {
    expect(pickContinue([course([lesson(66, progress({ maisAdianteSegundos: 40 }))])])?.percentAssistido).toBe(60)
  })
})

describe('textos dos totais e linha de estatísticas do curso', () => {
  it('singular com 1 e plural com 0 ou N', () => {
    expect([ofLessonsLabel(0), ofLessonsLabel(1), ofLessonsLabel(10)]).toEqual(['de 0 aulas', 'de 1 aula', 'de 10 aulas'])
    expect([ofCoursesLabel(1), ofCoursesLabel(3)]).toEqual(['de 1 curso', 'de 3 cursos'])
    expect(ofMinutesLabel(0)).toBe('de 0 min')
  })
  it('categoria · aulas · duração, sem separador sobrando quando falta uma parte', () => {
    expect(courseStatsLine('Marketing', 3, '4 min')).toBe('Marketing · 3 aulas · 4 min')
    expect(courseStatsLine('', 3, '4 min')).toBe('3 aulas · 4 min')
    expect(courseStatsLine('Marketing', 1, '')).toBe('Marketing · 1 aula')
    expect(courseStatsLine('  ', 0, '')).toBe('0 aulas')
  })
})

describe('botão do estado vazio de "Aulas concluídas"', () => {
  it('sem nenhum progresso: "Começar a aprender" na aula de boas-vindas', () => {
    const first = lesson(60)
    const action = completedEmptyAction([course([lesson(60)]), course([first, lesson(60)], true)])
    expect(action).toMatchObject({ label: 'Começar a aprender' })
    expect(action?.aula.aulaId).toBe(first.id)
  })
  it('com aula em andamento e nenhuma concluída: "Continuar" na mesma aula de "Continue de onde parou"', () => {
    const going = lesson(60, progress({ maisAdianteSegundos: 10, atualizadoEm: '2026-11-03T10:00:00.000Z' }))
    const courses = [course([lesson(60), going])]
    const action = completedEmptyAction(courses)
    expect(action?.label).toBe('Continuar')
    expect(action?.aula).toEqual(pickContinue(courses))
  })
  it('cursos liberados sem aulas: sem botão', () => {
    expect(completedEmptyAction([course([])])).toBeNull()
    expect(completedEmptyAction([])).toBeNull()
  })
})

describe('retomada do vídeo', () => {
  const at = (position: number, extra: Partial<ProgressLike> = {}) => lesson(100, progress({ posicaoSegundos: position, ...extra }))
  it('só retoma entre os primeiros 5 s e os últimos 10 s', () => {
    expect(resumePosition(at(4))).toBe(0)
    expect(resumePosition(at(5))).toBe(5)
    expect(resumePosition(at(50))).toBe(50)
    expect(resumePosition(at(90))).toBe(90)
    expect(resumePosition(at(91))).toBe(0)
  })
  it('aula concluída começa do início e duração desconhecida nunca retoma', () => {
    expect(resumePosition(at(50, { concluida: true }))).toBe(0)
    expect(resumePosition(lesson(0, progress({ posicaoSegundos: 50 })))).toBe(0)
    expect(resumePosition(lesson(100))).toBe(0)
  })
})

describe('conclusão automática', () => {
  it('conclui ao chegar a 90% da duração (89,9% não) e nunca sem duração', () => {
    expect(shouldAutoComplete(89.9, 100)).toBe(false)
    expect(shouldAutoComplete(90, 100)).toBe(true)
    expect(shouldAutoComplete(500, 0)).toBe(false)
  })
  it('só o cruzamento dos 90% conclui: depois de "Desmarcar conclusão" a próxima gravação não conclui de novo', () => {
    expect(crossedAutoComplete(null, 95, 100)).toBe(true)
    expect(crossedAutoComplete(80, 95, 100)).toBe(true)
    expect(crossedAutoComplete(92, 96, 100)).toBe(false)
    expect(crossedAutoComplete(10, 20, 100)).toBe(false)
  })
  it('limita os valores recebidos à duração e descarta o inválido', () => {
    expect(clampSeconds(150, 100)).toBe(100)
    expect(clampSeconds(-3, 100)).toBe(0)
    expect(clampSeconds(Number.NaN, 100)).toBe(0)
    expect(clampSeconds(500, 0)).toBe(500)
  })
})

describe('botão principal do curso', () => {
  it('"Começar o curso" quando nenhuma aula foi iniciada (abre a primeira)', () => {
    const lessons = [lesson(60), lesson(60)]
    expect(courseCta(lessons)).toMatchObject({ kind: 'comecar', label: 'Começar o curso', lesson: lessons[0] })
  })
  it('"Continuar" abre a primeira aula não concluída', () => {
    const lessons = [lesson(60, progress({ concluida: true })), lesson(60, progress({ maisAdianteSegundos: 5 })), lesson(60)]
    expect(courseCta(lessons)).toMatchObject({ kind: 'continuar', label: 'Continuar', lesson: lessons[1] })
    const noneStarted = [lesson(60, progress({ concluida: true })), lesson(60)]
    expect(courseCta(noneStarted)).toMatchObject({ kind: 'continuar', lesson: noneStarted[1] })
  })
  it('"Rever o curso" quando todas estão concluídas (abre a primeira)', () => {
    const lessons = [lesson(60, progress({ concluida: true })), lesson(60, progress({ concluida: true }))]
    expect(courseCta(lessons)).toMatchObject({ kind: 'rever', label: 'Rever o curso', lesson: lessons[0] })
    expect(courseState(lessons)).toBe('concluida')
  })
  it('curso sem aulas não tem botão', () => {
    expect(courseCta([])).toBeNull()
  })
})

describe('Continue de onde parou / Comece por aqui', () => {
  it('continua a aula em andamento com a gravação mais recente (concluída não conta)', () => {
    const older = lesson(60, progress({ maisAdianteSegundos: 5, atualizadoEm: '2026-11-01T10:00:00.000Z' }))
    const newer = lesson(60, progress({ maisAdianteSegundos: 5, atualizadoEm: '2026-11-03T10:00:00.000Z' }))
    const done = lesson(60, progress({ concluida: true, atualizadoEm: '2026-11-05T10:00:00.000Z' }))
    expect(pickContinue([course([older, done]), course([newer])])?.aulaId).toBe(newer.id)
    expect(pickContinue([course([done, lesson(60)])])).toBeNull()
  })
  it('"Comece por aqui" mostra a primeira aula do curso de boas-vindas', () => {
    const first = lesson(60)
    const welcome = course([first, lesson(60)], true)
    expect(pickStartHere([course([lesson(60)]), welcome])?.aulaId).toBe(first.id)
  })
  it('sem boas-vindas liberado (ou nenhum com a marca) usa a primeira aula do primeiro curso liberado', () => {
    const a = course([lesson(60)])
    const b = course([lesson(60)])
    expect(pickStartHere([a, b])?.aulaId).toBe(a.aulas[0]!.id)
  })
  it('some quando há progresso (inclusive com tudo concluído) ou nenhum curso liberado', () => {
    expect(pickStartHere([course([lesson(60, progress({ concluida: true }))], true)])).toBeNull()
    expect(pickStartHere([course([lesson(60, progress({ maisAdianteSegundos: 4 }))], true)])).toBeNull()
    expect(pickStartHere([])).toBeNull()
  })
})

describe('origem da ajuda', () => {
  it('a tela é o prefixo mais longo do menu e o detalhe conta como a tela principal', () => {
    expect(screenForCompanyPath('/acme/funil', 'acme')).toEqual({ href: '/funil', label: 'Funil' })
    expect(screenForCompanyPath('/acme/funil/6720a1b2c3d4e5f607182930?aba=x', 'acme')).toEqual({ href: '/funil', label: 'Funil' })
    expect(screenForCompanyPath('/acme/classificador/oportunidades', 'acme')?.href).toBe('/classificador/oportunidades')
  })
  it('rota desconhecida, home da empresa ou outra empresa não têm tela', () => {
    expect(screenForCompanyPath('/acme/nao-existe', 'acme')).toBeNull()
    expect(screenForCompanyPath('/acme', 'acme')).toBeNull()
    expect(screenForCompanyPath('/outra/funil', 'acme')).toBeNull()
    expect(screenForCompanyPath('/acmefunil/funil', 'acme')).toBeNull()
  })
  it('resolve a tela pelo href do menu e ignora o que não é tela', () => {
    expect(screenByHref('/campanhas')?.label).toBe('Campanhas')
    expect(screenByHref('/x')).toBeNull()
    expect(screenByHref(undefined)).toBeNull()
  })
  it('"voltar" só vale para caminho interno da própria empresa (com a query string)', () => {
    expect(safeReturnPath('/acme', 'acme')).toBe('/acme')
    expect(safeReturnPath('/acme/funil?etapa=2&q=a%20b', 'acme')).toBe('/acme/funil?etapa=2&q=a%20b')
    expect(safeReturnPath('/acme/funil/123', 'acme')).toBe('/acme/funil/123')
  })
  it.each(['/outra/funil', '/acmefunil', '//evil.com/acme/x', 'https://evil.com/acme', '/\\evil.com', '/acme/../outra/x', '/acme/x\n', 'acme/funil', '', null, undefined])(
    'ignora %j',
    (voltar) => {
      expect(safeReturnPath(voltar as string | null | undefined, 'acme')).toBeNull()
    },
  )
  it('monta o destino do botão com a empresa e o caminho completo', () => {
    expect(buildHelpHref('acme', '/acme/funil?etapa=2')).toBe('/aprender?empresa=acme&voltar=%2Facme%2Ffunil%3Fetapa%3D2')
  })
})

describe('busca de cursos e aulas', () => {
  const makeLesson = (cursoId: string, titulo: string, descricao = '', aprendizados: string[] = []): StudentLessonDto => ({
    id: `l-${titulo}`,
    cursoId,
    cursoSlug: cursoId,
    cursoTitulo: cursoId,
    ordem: 0,
    titulo,
    descricao,
    aprendizados: aprendizados.map((titulo) => ({ titulo, detalhe: '' })),
    telas: [],
    duracaoSegundos: 60,
    capaUrl: null,
    progresso: null,
  })
  const makeCourse = (id: string, titulo: string, categoriaId: string, aulas: StudentLessonDto[], descricao = ''): StudentCourseDto => ({
    id,
    slug: id,
    titulo,
    descricao,
    categoriaId,
    categoriaNome: categoriaId,
    icone: '',
    capaUrl: null,
    boasVindas: false,
    ordem: 0,
    aulas,
  })
  const courses = [
    makeCourse('vendas', 'Vendas no dia a dia', 'cat-vendas', [makeLesson('vendas', 'Como enviar uma cotação e uma proposta')]),
    makeCourse('campanhas', 'Campanhas de WhatsApp', 'cat-mkt', [makeLesson('campanhas', 'Como criar uma oferta'), makeLesson('campanhas', 'Como aprovar o envio', '', ['Acompanhar a planilha de resultados'])]),
    makeCourse('produtos', 'Catálogo de produtos', 'cat-cad', [makeLesson('produtos', 'Produtos e preços por planilha')]),
  ]

  it('sem busca devolve os cursos todos (ou os da categoria)', () => {
    expect(searchStudentCatalog(courses, '').cursos).toHaveLength(3)
    expect(searchStudentCatalog(courses, '', 'cat-mkt').cursos.map((c) => c.id)).toEqual(['campanhas'])
  })
  it('tolera erro de digitação e traz as aulas encontradas com os cursos delas', () => {
    const result = searchStudentCatalog(courses, 'propsota')
    expect(result.aulas.map((a) => a.titulo)).toContain('Como enviar uma cotação e uma proposta')
    expect(result.cursos.map((c) => c.id)).toContain('vendas')
  })
  it('acha pelo título do curso e pelos aprendizados da aula', () => {
    expect(searchStudentCatalog(courses, 'campanha').cursos.map((c) => c.id)).toContain('campanhas')
    expect(searchStudentCatalog(courses, 'planilha').cursos.map((c) => c.id).sort()).toEqual(['campanhas', 'produtos'])
  })
  it('respeita a categoria e devolve vazio quando nada casa', () => {
    expect(searchStudentCatalog(courses, 'planilha', 'cat-cad').cursos.map((c) => c.id)).toEqual(['produtos'])
    const none = searchStudentCatalog(courses, 'xyzxyzxyz')
    expect(none.aulas).toEqual([])
    expect(none.cursos).toEqual([])
  })
})
