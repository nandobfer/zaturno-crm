/** Tipos das respostas da API da área dos alunos (`/api/learning/me/**`). Client-safe. */

export type LessonStateValue = "nao_iniciada" | "em_andamento" | "concluida"

/** Progresso da pessoa numa aula (datas em ISO). */
export interface StudentProgressDto {
    posicaoSegundos: number
    maisAdianteSegundos: number
    concluida: boolean
    concluidaEm: string | null
    /** Última gravação; ordena "Continue de onde parou". */
    atualizadoEm: string | null
}

export interface StudentLessonDto {
    id: string
    cursoId: string
    cursoSlug: string
    cursoTitulo: string
    ordem: number
    titulo: string
    descricao: string
    /** Título e detalhe dos itens de "O que você vai aprender" (a busca também olha o texto). */
    aprendizados: Array<{ titulo: string; detalhe: string }>
    /** Rotas do CRM (sem o slug) que a aula ensina. */
    telas: string[]
    duracaoSegundos: number
    capaUrl: string | null
    progresso: StudentProgressDto | null
}

export interface StudentCourseDto {
    id: string
    slug: string
    titulo: string
    descricao: string
    categoriaId: string
    categoriaNome: string
    icone: string
    capaUrl: string | null
    boasVindas: boolean
    ordem: number
    aulas: StudentLessonDto[]
}

export interface StudentCategoryDto {
    id: string
    nome: string
}

export interface StudentCatalogDto {
    cursos: StudentCourseDto[]
    /** Categorias ativas que têm ao menos um curso liberado para a pessoa. */
    categorias: StudentCategoryDto[]
}

export interface StudentLessonRefDto {
    aulaId: string
    cursoSlug: string
    cursoTitulo: string
    titulo: string
    capaUrl: string | null
    duracaoSegundos: number
    /** Quanto da aula já foi assistido (0–100, para baixo; no máximo 99 antes de concluir). */
    percentAssistido: number
}

export interface StudentStatsDto {
    aulasConcluidas: number
    cursosConcluidos: number
    minutosAssistidos: number
    /** Totais dos cursos liberados para a pessoa (o "de N" de cada número). */
    aulasTotal: number
    cursosTotal: number
    /** Soma das durações das aulas liberadas, em minutos inteiros (para baixo). */
    minutosTotal: number
}

export interface ScreenHelpDto {
    empresa: { slug: string; nome: string }
    /** Rótulo da tela no menu; `null` quando a rota não é conhecida. */
    telaLabel: string | null
    aulas: StudentLessonRefDto[]
}

export interface StudentHomeDto {
    continuar: StudentLessonRefDto | null
    comeceAqui: StudentLessonRefDto | null
    numeros: StudentStatsDto
    /** `null` sem origem válida (ou sem acesso à empresa). */
    ajuda: ScreenHelpDto | null
    /** A pessoa não vê nenhum curso. */
    semCursos: boolean
}

export interface StudentLessonDetailDto {
    curso: StudentCourseDto
    aula: StudentLessonDto
    capitulos: Array<{ titulo: string; inicioSegundos: number }>
    /** URL assinada do vídeo; `null` quando a aula não tem arquivo. */
    videoUrl: string | null
}

export interface CompletedLessonDto {
    aulaId: string
    cursoSlug: string
    cursoTitulo: string
    titulo: string
    concluidaEm: string
}

export interface ResetProgressDto {
    aulasApagadas: number
}
