import type { AccessOptionsDto, CourseDetailDto, CourseListItemDto, LessonDto } from '@/features/learning/types'

export const CAT1 = 'a'.repeat(24)
export const CAT2 = 'b'.repeat(24)

export const CATEGORIES = [
  { id: CAT1, nome: 'Vendas', ativa: true, cursosCount: 2 },
  { id: CAT2, nome: 'Gestão', ativa: false, cursosCount: 1 },
]

export const OPTIONS: AccessOptionsDto = {
  companies: [
    { id: 'emp1', nome: 'Acme', ativa: true },
    { id: 'emp2', nome: 'Beta', ativa: false },
  ],
  roles: [
    { id: 'adm', nome: 'Administrador', cor: 'vermelho', ativo: true, isAdmin: true },
    { id: 'p1', nome: 'Vendedor', cor: 'azul', ativo: true, isAdmin: false },
    { id: 'p2', nome: 'Antigo', cor: 'cinza', ativo: false, isAdmin: false },
  ],
}

export function makeCourse(overrides: Partial<CourseListItemDto> = {}): CourseListItemDto {
  return {
    id: 'c1',
    slug: 'vendas-basico',
    titulo: 'Vendas básico',
    descricao: 'Primeiros passos em vendas.',
    categoriaId: CAT1,
    categoriaNome: 'Vendas',
    categoriaAtiva: true,
    icone: 'handshake',
    boasVindas: false,
    status: 'rascunho',
    ordem: 0,
    capaUrl: null,
    capaEnviada: false,
    aulasPublicadas: 2,
    aulasTotal: 3,
    duracaoSegundos: 3900,
    empresas: { todas: true, ids: [] },
    perfis: [],
    excecoes: [],
    ...overrides,
  }
}

export function makeCourseDetail(overrides: Partial<CourseDetailDto> = {}): CourseDetailDto {
  return { ...makeCourse(), outroBoasVindas: null, temProgresso: false, ...overrides }
}

export function makeLesson(overrides: Partial<LessonDto> = {}): LessonDto {
  return {
    id: 'l1',
    cursoId: 'c1',
    ordem: 0,
    titulo: 'Boas vindas ao crm',
    descricao: '',
    aprendizados: [],
    telas: [],
    video: { nomeArquivo: 'boas-vindas.mp4', tamanho: 1000, duracaoSegundos: 95 },
    videoUrl: 'https://signed.test/video.mp4',
    capaUrl: null,
    capaOrigem: 'video',
    capitulos: [],
    status: 'rascunho',
    pessoasComProgresso: 0,
    ...overrides,
  }
}
