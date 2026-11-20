import type { StudentCatalogDto, StudentCourseDto, StudentHomeDto, StudentLessonDetailDto, StudentLessonDto, StudentProgressDto } from '@/features/learning/student-types'

export const progressOf = (overrides: Partial<StudentProgressDto> = {}): StudentProgressDto => ({
  posicaoSegundos: 0,
  maisAdianteSegundos: 0,
  concluida: false,
  concluidaEm: null,
  atualizadoEm: null,
  ...overrides,
})

export function makeStudentLesson(overrides: Partial<StudentLessonDto> = {}): StudentLessonDto {
  return {
    id: 'a1',
    cursoId: 'c1',
    cursoSlug: 'vendas',
    cursoTitulo: 'Vendas no dia a dia',
    ordem: 1,
    titulo: 'Como mover seus negócios no funil',
    descricao: 'Arraste os cartões entre as etapas.',
    aprendizados: [
      { titulo: 'Mover um cartão', detalhe: 'Arrastar entre as etapas.' },
      { titulo: 'Filtrar o funil', detalhe: '' },
      { titulo: 'Ver o histórico', detalhe: 'Linha do tempo do negócio.' },
    ],
    telas: ['/funil'],
    duracaoSegundos: 100,
    capaUrl: null,
    progresso: null,
    ...overrides,
  }
}

export function makeStudentCourse(overrides: Partial<StudentCourseDto> = {}, lessons?: StudentLessonDto[]): StudentCourseDto {
  const base: StudentCourseDto = {
    id: 'c1',
    slug: 'vendas',
    titulo: 'Vendas no dia a dia',
    descricao: 'Atender o cliente no WhatsApp e fechar com cotação.',
    categoriaId: 'cat1',
    categoriaNome: 'Vendas',
    icone: 'handshake',
    capaUrl: null,
    boasVindas: false,
    ordem: 0,
    aulas: [],
    ...overrides,
  }
  const aulas = lessons ?? (overrides.aulas ?? [makeStudentLesson({ cursoId: base.id, cursoSlug: base.slug, cursoTitulo: base.titulo })])
  return { ...base, aulas }
}

export const makeCatalog = (cursos: StudentCourseDto[], categorias = [{ id: 'cat1', nome: 'Vendas' }]): StudentCatalogDto => ({ cursos, categorias })

export function makeHome(overrides: Partial<StudentHomeDto> = {}): StudentHomeDto {
  return { continuar: null, comeceAqui: null, numeros: { aulasConcluidas: 0, cursosConcluidos: 0, minutosAssistidos: 0, aulasTotal: 0, cursosTotal: 0, minutosTotal: 0 }, ajuda: null, semCursos: false, ...overrides }
}

export function makeLessonDetail(course: StudentCourseDto, aulaId: string, extra: Partial<StudentLessonDetailDto> = {}): StudentLessonDetailDto {
  const aula = course.aulas.find((item) => item.id === aulaId)!
  return { curso: course, aula, capitulos: [], videoUrl: 'https://signed.test/v.mp4', ...extra }
}

/** Resposta `{ success, data }` do axios. */
export const respond = (data: unknown) => ({ data: { success: true, data } })
export const httpError = (status: number, error = 'erro') => Object.assign(new Error(String(status)), { isAxiosError: true, response: { status, data: { success: false, error } } })
