import type { CourseStatusValue, LessonStatusValue } from "./constants"

/** Tipos das respostas da API do painel de cursos (client-safe). */

export interface CourseAccessDto {
    todas: boolean
    ids: string[]
}

/** Perfil bloqueado numa empresa específica (o curso está liberado para os dois, mas não para esta combinação). */
export interface CourseAccessExceptionDto {
    empresaId: string
    perfilId: string
}

export interface CourseListItemDto {
    id: string
    slug: string
    titulo: string
    descricao: string
    categoriaId: string
    categoriaNome: string
    categoriaAtiva: boolean
    icone: string
    boasVindas: boolean
    status: CourseStatusValue
    ordem: number
    capaUrl: string | null
    capaEnviada: boolean
    aulasPublicadas: number
    aulasTotal: number
    duracaoSegundos: number
    empresas: CourseAccessDto
    perfis: string[]
    excecoes: CourseAccessExceptionDto[]
}

export interface CourseDetailDto extends CourseListItemDto {
    /** Outro curso que hoje tem a marca de boas-vindas. */
    outroBoasVindas: { id: string; slug: string; titulo: string } | null
    /** Alguma aula do curso tem pessoas com progresso (bloqueia a exclusão fora do rascunho). */
    temProgresso: boolean
}

export interface LessonDto {
    id: string
    cursoId: string
    ordem: number
    titulo: string
    descricao: string
    aprendizados: Array<{ titulo: string; detalhe: string }>
    telas: string[]
    video: { nomeArquivo: string; tamanho: number; duracaoSegundos: number } | null
    videoUrl: string | null
    capaUrl: string | null
    capaOrigem: "video" | "enviada" | null
    capitulos: Array<{ titulo: string; inicioSegundos: number }>
    status: LessonStatusValue
    /** Quantas pessoas já têm progresso nesta aula. */
    pessoasComProgresso: number
}

export interface AccessOptionsDto {
    companies: Array<{ id: string; nome: string; ativa: boolean }>
    roles: Array<{ id: string; nome: string; cor: string; ativo: boolean; isAdmin: boolean }>
}

export interface RoleCoursesDto {
    /** `excecoes`: nomes das empresas em que este perfil está bloqueado no curso ("Exceto em"). */
    cursos: Array<{ id: string; titulo: string; status: CourseStatusValue; marcado: boolean; excecoes: string[] }>
}

export interface VideoStartDto {
    aulaId: string
    key: string
    uploadId: string
    partSize: number
    totalParts: number
    /** PUT assinado do quadro tirado do vídeo (JPEG) e a chave que vai no `complete`. */
    frameKey: string
    frameUploadUrl: string
}
