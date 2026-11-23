import { describe, expect, it } from 'vitest'
import { canSeeCourse } from '@/features/learning/utils/can-see-course'
import { companiesSummary, rolesSummary } from '@/features/learning/utils/access-summary'
import { formatMmss, parseMmss, toChapterRows, validateChapters } from '@/features/learning/utils/chapters'
import { countByStatus, filterCourses, isCourseListFiltered } from '@/features/learning/utils/course-filters'
import { courseSlugError, slugifyCourseTitle, suggestCourseSlug } from '@/features/learning/utils/course-slug'
import { lessonTitleFromFileName } from '@/features/learning/utils/lesson-title-from-file'
import { coursesCountLabel, formatTotalDuration, lessonsCountLabel } from '@/features/learning/utils/lessons-count-label'
import { coverFileError, videoFileError } from '@/features/learning/utils/media-validation'
import { lessonPublishPending } from '@/features/learning/utils/publish-requirements'
import { canDeleteItem, effectiveCourseCoverKey, sameIdSet } from '@/features/learning/utils/rules'
import { sanitizeScreens } from '@/features/learning/utils/crm-screens'
import { courseAccessChangeSchema } from '@/features/learning/schemas/learning.schema'

describe('endereço (slug) do curso', () => {
  it('gera o endereço a partir do título, sem acento e com hífen', () => {
    expect(slugifyCourseTitle('Vendas: Primeiros Passos!')).toBe('vendas-primeiros-passos')
    expect(slugifyCourseTitle('  Gestão  ')).toBe('gestao')
  })

  it('a sugestão ganha -2, -3… quando o endereço já existe ou é reservado', () => {
    expect(suggestCourseSlug('Vendas', [])).toBe('vendas')
    expect(suggestCourseSlug('Vendas', ['vendas'])).toBe('vendas-2')
    expect(suggestCourseSlug('Vendas', ['vendas', 'vendas-2'])).toBe('vendas-3')
    expect(suggestCourseSlug('Novo', [])).toBe('novo-2')
  })

  it('respeita o limite de 40 caracteres ao acrescentar o sufixo', () => {
    const title = 'a'.repeat(60)
    const slug = suggestCourseSlug(title, ['a'.repeat(40)])
    expect(slug.length).toBeLessThanOrEqual(40)
    expect(slug.endsWith('-2')).toBe(true)
  })

  it('valida o formato e o endereço reservado "novo"', () => {
    expect(courseSlugError('vendas')).toBeNull()
    expect(courseSlugError('')).toBe('Informe o endereço.')
    expect(courseSlugError('Vendas')).toMatch(/minúsculas/)
    expect(courseSlugError('-vendas')).toMatch(/hífen/)
    expect(courseSlugError('ab')).toMatch(/3 a 40/)
    expect(courseSlugError('novo')).toMatch(/reservado/)
    // As abas da lista de Cursos ocupam esses segmentos no caminho (ZC-27).
    expect(courseSlugError('cursos')).toMatch(/reservado/)
    expect(courseSlugError('categorias')).toMatch(/reservado/)
    expect(suggestCourseSlug('Categorias')).toBe('categorias-2')
  })

  it('título sem letras ou números não gera sugestão', () => {
    expect(suggestCourseSlug('!!!', [])).toBe('')
  })
})

describe('título da aula a partir do arquivo', () => {
  it('troca separadores por espaço e capitaliza a primeira letra', () => {
    expect(lessonTitleFromFileName('boas-vindas_ao-crm.mp4')).toBe('Boas vindas ao crm')
    expect(lessonTitleFromFileName('C:\\videos\\Aula 01.MP4')).toBe('Aula 01')
  })
})

describe('capítulos', () => {
  it('lê e formata mm:ss', () => {
    expect(parseMmss('01:30')).toBe(90)
    expect(parseMmss('1:5')).toBeNull()
    expect(parseMmss('00:75')).toBeNull()
    expect(formatMmss(90)).toBe('01:30')
  })

  it('aponta as mensagens pedidas', () => {
    const errors = validateChapters(
      [
        { titulo: '', inicio: '00:10' },
        { titulo: 'B', inicio: '1' },
        { titulo: 'C', inicio: '05:00' },
        { titulo: 'D', inicio: '00:10' },
      ],
      120,
    )
    expect(errors[0]).toEqual({ titulo: 'Informe o título do capítulo.' })
    expect(errors[1]).toEqual({ inicio: 'Use mm:ss.' })
    expect(errors[2]).toEqual({ inicio: 'O capítulo começa depois do fim do vídeo.' })
    expect(errors[3]).toEqual({ inicio: 'Dois capítulos começam no mesmo momento.' })
  })

  it('sem duração conhecida, não avalia o fim do vídeo; grava em ordem de tempo', () => {
    expect(validateChapters([{ titulo: 'A', inicio: '99:00' }], null)).toEqual([null])
    expect(toChapterRows([{ titulo: 'B', inicio: '02:00' }, { titulo: 'A', inicio: '00:30' }]).map((row) => row.titulo)).toEqual(['A', 'B'])
  })
})

describe('pendências para publicar a aula', () => {
  const full = { titulo: 'T', descricao: 'D', aprendizados: [1, 2, 3].map((n) => ({ titulo: `t${n}`, detalhe: `d${n}` })), hasVideo: true }

  it('aula completa não tem pendência', () => {
    expect(lessonPublishPending(full)).toEqual([])
  })

  it('lista o que falta com as mensagens pedidas', () => {
    const pending = lessonPublishPending({ titulo: ' ', descricao: '', aprendizados: [{ titulo: 'a', detalhe: '' }], hasVideo: false })
    expect(pending.map((item) => item.message)).toEqual([
      'Envie o vídeo da aula.',
      'Informe o título.',
      'Informe a descrição.',
      'Preencha os três itens de "O que você vai aprender".',
    ])
  })
})

describe('quem vê o curso (empresa E perfil)', () => {
  const course = { empresas: { todas: false, ids: ['e1'] }, perfis: ['p1'] }

  it('exige uma empresa marcada E um perfil marcado', () => {
    expect(canSeeCourse(course, { companyIds: ['e1', 'e2'], roleIds: ['p1'], isAdmin: false })).toBe(true)
    expect(canSeeCourse(course, { companyIds: ['e2'], roleIds: ['p1'], isAdmin: false })).toBe(false)
    expect(canSeeCourse(course, { companyIds: ['e1'], roleIds: ['p2'], isAdmin: false })).toBe(false)
  })

  it('"Todas as empresas" libera qualquer empresa, mas ainda exige perfil', () => {
    const all = { empresas: { todas: true, ids: [] }, perfis: ['p1'] }
    expect(canSeeCourse(all, { companyIds: ['nova'], roleIds: ['p1'], isAdmin: false })).toBe(true)
    expect(canSeeCourse(all, { companyIds: [], roleIds: ['p1'], isAdmin: false })).toBe(false)
    expect(canSeeCourse(all, { companyIds: ['nova'], roleIds: [], isAdmin: false })).toBe(false)
  })

  it('o Administrador vê todos, mesmo sem empresa e sem perfil marcados', () => {
    expect(canSeeCourse({ empresas: { todas: false, ids: [] }, perfis: [] }, { companyIds: [], roleIds: [], isAdmin: true })).toBe(true)
  })
})

describe('quem vê o curso com exceções (perfil bloqueado numa empresa)', () => {
  // Curso liberado para as empresas A, B e C e para os perfis 1 a 4, mas o perfil 4 bloqueado só na empresa B.
  const course = { empresas: { todas: false, ids: ['A', 'B', 'C'] }, perfis: ['p1', 'p2', 'p3', 'p4'], excecoes: [{ empresaId: 'B', perfilId: 'p4' }] }
  const viewer = (companyIds: string[], roleIds: string[]) => ({ companyIds, roleIds, isAdmin: false })

  it('o perfil 4 não vê na empresa B, mas vê nas empresas A e C', () => {
    expect(canSeeCourse(course, viewer(['B'], ['p4']))).toBe(false)
    expect(canSeeCourse(course, viewer(['A'], ['p4']))).toBe(true)
    expect(canSeeCourse(course, viewer(['C'], ['p4']))).toBe(true)
  })

  it('os outros perfis continuam vendo na empresa B', () => {
    expect(canSeeCourse(course, viewer(['B'], ['p1']))).toBe(true)
    expect(canSeeCourse(course, viewer(['B'], ['p3']))).toBe(true)
  })

  it('quem tem outro perfil liberado na empresa B vê, mesmo com o perfil 4 bloqueado lá', () => {
    expect(canSeeCourse(course, viewer(['B'], ['p4', 'p2']))).toBe(true)
  })

  it('quem é da empresa B e de outra empresa com o perfil 4 vê pela outra empresa', () => {
    expect(canSeeCourse(course, viewer(['B', 'A'], ['p4']))).toBe(true)
    expect(canSeeCourse(course, viewer(['B', 'D'], ['p4']))).toBe(false)
  })

  it('com "Todas as empresas" a exceção continua valendo e uma empresa cadastrada depois não tem exceção', () => {
    const all = { ...course, empresas: { todas: true, ids: [] } }
    expect(canSeeCourse(all, viewer(['B'], ['p4']))).toBe(false)
    expect(canSeeCourse(all, viewer(['nova'], ['p4']))).toBe(true)
  })

  it('sem exceções (campo ausente ou vazio) a regra é a de antes, e o Administrador sempre vê', () => {
    const semCampo = { empresas: course.empresas, perfis: course.perfis }
    expect(canSeeCourse(semCampo, viewer(['B'], ['p4']))).toBe(true)
    expect(canSeeCourse({ ...course, excecoes: [] }, viewer(['B'], ['p4']))).toBe(true)
    expect(canSeeCourse(course, { companyIds: ['B'], roleIds: ['p4'], isAdmin: true })).toBe(true)
  })
})

describe('resumo do acesso', () => {
  const roles = [
    { id: 'a', nome: 'Administrador', ativo: true },
    { id: 'b', nome: 'Vendas', ativo: true },
    { id: 'c', nome: 'Gestão', ativo: true },
    { id: 'd', nome: 'Marketing', ativo: true },
    { id: 'e', nome: 'Antigo', ativo: false },
    { id: 'f', nome: 'Financeiro', ativo: true },
  ]

  it('empresas', () => {
    expect(companiesSummary({ todas: true, ids: [] })).toBe('Todas as empresas')
    expect(companiesSummary({ todas: false, ids: [] })).toBe('Nenhuma empresa')
    expect(companiesSummary({ todas: false, ids: ['1', '2'] })).toBe('2 empresas')
  })

  it('perfis: só administradores, nomes (até três e +N) e todos', () => {
    expect(rolesSummary([], roles, 'a')).toBe('Só administradores')
    expect(rolesSummary(['b'], roles, 'a')).toBe('Vendas')
    expect(rolesSummary(['b', 'c', 'd', 'e'], roles, 'a')).toBe('Vendas, Gestão, Marketing +1')
    expect(rolesSummary(['b', 'c', 'd', 'f'], roles, 'a')).toBe('Todos os perfis')
  })
})

describe('lista de cursos: busca, filtro e textos', () => {
  const courses = [
    { titulo: 'Gestão de Estoque', status: 'publicado' },
    { titulo: 'Vendas', status: 'rascunho' },
    { titulo: 'Atendimento', status: 'arquivado' },
  ]

  it('busca ignora acentos e maiúsculas e combina com o status', () => {
    expect(filterCourses(courses, { busca: 'gestao', status: 'todos' })).toHaveLength(1)
    expect(filterCourses(courses, { busca: '', status: 'rascunho' }).map((c) => c.titulo)).toEqual(['Vendas'])
    expect(filterCourses(courses, { busca: 'vendas', status: 'publicado' })).toHaveLength(0)
  })

  it('conta por status e detecta lista filtrada (arrastar desligado)', () => {
    expect(countByStatus(courses)).toEqual({ todos: 3, rascunho: 1, publicado: 1, arquivado: 1 })
    expect(isCourseListFiltered({ busca: '', status: 'todos' })).toBe(false)
    expect(isCourseListFiltered({ busca: 'a', status: 'todos' })).toBe(true)
    expect(isCourseListFiltered({ busca: '', status: 'publicado' })).toBe(true)
  })

  it('textos de quantidade e duração', () => {
    expect(lessonsCountLabel(0, 0)).toBe('Nenhuma aula')
    expect(lessonsCountLabel(2, 5)).toBe('2 de 5 aulas publicadas')
    expect(lessonsCountLabel(1, 1)).toBe('1 de 1 aula publicada')
    expect(coursesCountLabel(0)).toBe('Nenhum curso')
    expect(coursesCountLabel(1)).toBe('1 curso')
    expect(coursesCountLabel(3)).toBe('3 cursos')
    expect(formatTotalDuration(3900)).toBe('1 h 05 min')
    expect(formatTotalDuration(720)).toBe('12 min')
  })
})

describe('exclusão, capa e arquivos', () => {
  it('exclui em rascunho ou sem progresso; bloqueia fora do rascunho com progresso', () => {
    expect(canDeleteItem('rascunho', true)).toBe(true)
    expect(canDeleteItem('publicado', false)).toBe(true)
    expect(canDeleteItem('publicado', true)).toBe(false)
    expect(canDeleteItem('arquivada', true)).toBe(false)
  })

  it('capa enviada vence; sem ela vale a da primeira aula publicada; sem nenhuma, capa neutra', () => {
    expect(effectiveCourseCoverKey({ capa: { key: 'a' }, firstPublishedLessonCoverKey: 'b' })).toBe('a')
    expect(effectiveCourseCoverKey({ capa: null, firstPublishedLessonCoverKey: 'b' })).toBe('b')
    expect(effectiveCourseCoverKey({ capa: null, firstPublishedLessonCoverKey: null })).toBeNull()
  })

  it('reordenação exige exatamente os mesmos ids', () => {
    expect(sameIdSet(['1', '2'], ['2', '1'])).toBe(true)
    expect(sameIdSet(['1', '2'], ['1'])).toBe(false)
    expect(sameIdSet(['1', '2'], ['1', '3'])).toBe(false)
    expect(sameIdSet(['1', '2'], ['1', '1'])).toBe(false)
  })

  it('só aceita MP4 de até 500 MB e capa JPG/PNG de até 5 MB', () => {
    expect(videoFileError({ type: 'video/mp4', size: 10, name: 'a.mp4' })).toBeNull()
    expect(videoFileError({ type: 'video/quicktime', size: 10, name: 'a.mov' })).toBe('Envie um vídeo MP4 de até 500 MB.')
    expect(videoFileError({ type: 'video/mp4', size: 501 * 1024 * 1024, name: 'a.mp4' })).toBe('Envie um vídeo MP4 de até 500 MB.')
    expect(coverFileError({ type: 'image/png', size: 100 })).toBeNull()
    expect(coverFileError({ type: 'image/gif', size: 100 })).toBe('Envie uma imagem JPG ou PNG de até 5 MB.')
    expect(coverFileError({ type: 'image/jpeg', size: 6 * 1024 * 1024 })).toBe('Envie uma imagem JPG ou PNG de até 5 MB.')
  })

  it('telas desconhecidas são descartadas', () => {
    expect(sanitizeScreens(['/funil', '/nao-existe', '/funil'])).toEqual(['/funil'])
  })
})

describe('mudança de acesso (contrato da rota PATCH /courses/{slug}/access)', () => {
  it('aceita "Todos os perfis" só com `marcado` e recusa `marcado` ausente ou id extra de outro tipo', () => {
    expect(courseAccessChangeSchema.safeParse({ tipo: 'perfis', marcado: true }).success).toBe(true)
    expect(courseAccessChangeSchema.safeParse({ tipo: 'perfis', marcado: false }).success).toBe(true)
    expect(courseAccessChangeSchema.safeParse({ tipo: 'perfis' }).success).toBe(false)
    expect(courseAccessChangeSchema.safeParse({ tipo: 'perfil', marcado: true }).success).toBe(false)
  })

  it('aceita a combinação (empresa × perfil) com os dois ids e `marcado`, e recusa id ausente ou inválido', () => {
    const a = 'a'.repeat(24)
    const b = 'b'.repeat(24)
    expect(courseAccessChangeSchema.safeParse({ tipo: 'combinacao', empresaId: a, perfilId: b, marcado: false }).success).toBe(true)
    expect(courseAccessChangeSchema.safeParse({ tipo: 'combinacao', empresaId: a, marcado: false }).success).toBe(false)
    expect(courseAccessChangeSchema.safeParse({ tipo: 'combinacao', empresaId: 'x', perfilId: b, marcado: false }).success).toBe(false)
    expect(courseAccessChangeSchema.safeParse({ tipo: 'combinacao', empresaId: a, perfilId: b }).success).toBe(false)
  })
})
