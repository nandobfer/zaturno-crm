import { z } from "zod"
import {
    CATEGORY_NAME_MAX,
    CHAPTER_TITLE_MAX,
    COURSE_DESCRIPTION_MAX,
    COURSE_TITLE_MAX,
    LEARNED_DETAIL_MAX,
    LEARNED_ITEMS,
    LEARNED_TITLE_MAX,
    LESSON_DESCRIPTION_MAX,
    LESSON_TITLE_MAX,
    MAX_VIDEO_BYTES,
    MAX_COVER_BYTES,
    COVER_MIMES,
    VIDEO_MIME,
    MSG,
} from "../constants"
import { courseSlugError } from "../utils/course-slug"

/** Schemas Zod compartilhados entre as rotas da API e os formulários do painel de cursos. */

export const objectIdSchema = z.string().regex(/^[0-9a-fA-F]{24}$/, "ID inválido")

const categoryIdField = z.string().regex(/^[0-9a-fA-F]{24}$/, "Escolha a categoria.")

const slugField = z
    .string()
    .trim()
    .superRefine((value, ctx) => {
        const error = courseSlugError(value)
        if (error) ctx.addIssue({ code: "custom", message: error })
    })

// ---------- Categorias ----------
const categoryName = z.string().trim().min(1, "Informe o nome.").max(CATEGORY_NAME_MAX, `Use até ${CATEGORY_NAME_MAX} caracteres.`)
export const categoryCreateSchema = z.object({ nome: categoryName })
export const categoryUpdateSchema = z
    .object({ nome: categoryName.optional(), ativa: z.boolean().optional() })
    .refine((value) => value.nome !== undefined || value.ativa !== undefined, "Nada para alterar")
export type CategoryCreateInput = z.infer<typeof categoryCreateSchema>
export type CategoryUpdateInput = z.infer<typeof categoryUpdateSchema>

// ---------- Cursos ----------
const courseTitle = z.string().trim().min(1, "Informe o título.").max(COURSE_TITLE_MAX, `Use até ${COURSE_TITLE_MAX} caracteres.`)

export const courseCreateSchema = z.object({
    titulo: courseTitle,
    slug: slugField,
    categoriaId: categoryIdField,
})
export type CourseCreateInput = z.infer<typeof courseCreateSchema>

export const courseDataSchema = z.object({
    titulo: courseTitle,
    slug: slugField,
    categoriaId: categoryIdField,
    descricao: z.string().trim().min(1, "Informe a descrição.").max(COURSE_DESCRIPTION_MAX, `Use até ${COURSE_DESCRIPTION_MAX} caracteres.`),
    icone: z.string().trim().min(1, "Escolha o ícone."),
    boasVindas: z.boolean(),
})
export type CourseDataInput = z.infer<typeof courseDataSchema>

export const idListSchema = z.object({ ids: z.array(objectIdSchema).max(500) })

export const courseAccessChangeSchema = z.discriminatedUnion("tipo", [
    z.object({ tipo: z.literal("todas"), marcado: z.boolean() }),
    z.object({ tipo: z.literal("empresa"), id: objectIdSchema, marcado: z.boolean() }),
    z.object({ tipo: z.literal("perfil"), id: objectIdSchema, marcado: z.boolean() }),
    z.object({ tipo: z.literal("perfis"), marcado: z.boolean() }),
    /** Um quadrado da grade: `marcado: false` bloqueia o perfil só naquela empresa (exceção); `true` devolve o acesso. */
    z.object({ tipo: z.literal("combinacao"), empresaId: objectIdSchema, perfilId: objectIdSchema, marcado: z.boolean() }),
])
export type CourseAccessChange = z.infer<typeof courseAccessChangeSchema>

/**
 * Mudança do grupo Aprender de UM perfil: só o que ESTE formulário alterou (o servidor aplica `$addToSet`/`$pull`
 * nesses cursos). Mandar a lista inteira desfaria o que outra pessoa mudou no curso enquanto o formulário estava aberto.
 */
export const roleCoursesSchema = z
    .object({ adicionar: z.array(objectIdSchema).max(500), remover: z.array(objectIdSchema).max(500) })
    .refine((value) => !value.adicionar.some((id) => value.remover.includes(id)), "O mesmo curso não pode ser adicionado e removido")

// ---------- Aulas ----------
export const lessonContentSchema = z.object({
    titulo: z.string().trim().max(LESSON_TITLE_MAX, `Use até ${LESSON_TITLE_MAX} caracteres.`),
    descricao: z.string().trim().max(LESSON_DESCRIPTION_MAX, `Use até ${LESSON_DESCRIPTION_MAX} caracteres.`),
    aprendizados: z
        .array(
            z.object({
                titulo: z.string().trim().max(LEARNED_TITLE_MAX, `Use até ${LEARNED_TITLE_MAX} caracteres.`),
                detalhe: z.string().trim().max(LEARNED_DETAIL_MAX, `Use até ${LEARNED_DETAIL_MAX} caracteres.`),
            }),
        )
        .max(LEARNED_ITEMS),
    telas: z.array(z.string().trim().min(1).max(120)).max(60),
    capitulos: z
        .array(
            z.object({
                titulo: z.string().trim().max(CHAPTER_TITLE_MAX),
                inicioSegundos: z.number().int().min(0).max(24 * 3600),
            }),
        )
        .max(100),
})
export type LessonContentInput = z.infer<typeof lessonContentSchema>

// ---------- Mídia ----------
export const videoStartSchema = z.object({
    cursoSlug: z.string().trim().min(1),
    aulaId: objectIdSchema.optional(),
    nomeArquivo: z.string().trim().min(1).max(200),
    tamanho: z.number().int().positive().max(MAX_VIDEO_BYTES, MSG.videoInvalid),
    mimeType: z.literal(VIDEO_MIME, { message: MSG.videoInvalid }),
    /** Confirmado pelo administrador quando a aula já foi assistida por alguém (troca do vídeo). */
    confirmaTroca: z.boolean().optional(),
})

export const videoPartsSchema = z.object({
    key: z.string().min(1),
    uploadId: z.string().min(1),
    partNumbers: z.array(z.number().int().min(1).max(10_000)).min(1).max(50),
})

export const videoCompleteSchema = z.object({
    cursoSlug: z.string().trim().min(1),
    aulaId: objectIdSchema,
    key: z.string().min(1),
    uploadId: z.string().min(1),
    parts: z.array(z.object({ partNumber: z.number().int().min(1), etag: z.string().min(1) })).min(1),
    nomeArquivo: z.string().trim().min(1).max(200),
    duracaoSegundos: z.number().positive().max(24 * 3600),
    quadroKey: z.string().min(1).optional(),
})

export const videoAbortSchema = z.object({ key: z.string().min(1), uploadId: z.string().min(1), frameKey: z.string().min(1).optional() })

export const coverPresignSchema = z.object({
    acao: z.literal("presign"),
    mimeType: z.enum(COVER_MIMES, { message: MSG.coverInvalid }),
    tamanho: z.number().int().positive().max(MAX_COVER_BYTES, MSG.coverInvalid),
})
export const coverConfirmSchema = z.object({
    acao: z.literal("confirm"),
    key: z.string().min(1),
    nomeArquivo: z.string().trim().min(1).max(200).optional(),
})
export const coverBodySchema = z.discriminatedUnion("acao", [coverPresignSchema, coverConfirmSchema])
