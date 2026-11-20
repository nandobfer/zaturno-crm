import type { Types } from "mongoose"
import type { CourseDetailDto, CourseListItemDto, LessonDto } from "../types"
import type { CourseStatusValue, LessonStatusValue } from "../constants"
import { LearningProgress } from "@/lib/db/models/LearningProgress"
import { idOf, signedUrl } from "./shared"

export interface CourseRow {
    _id: Types.ObjectId
    slug: string
    titulo: string
    descricao?: string
    categoriaId: Types.ObjectId
    icone?: string
    capa?: { key?: string | null; nomeArquivo?: string | null } | null
    boasVindas?: boolean
    status: CourseStatusValue
    ordem: number
    empresas?: { todas?: boolean; ids?: unknown[] } | null
    perfis?: unknown[]
    excecoes?: Array<{ empresaId?: unknown; perfilId?: unknown }> | null
}

export interface LessonRow {
    _id: Types.ObjectId
    cursoId: Types.ObjectId
    ordem: number
    titulo?: string
    descricao?: string
    aprendizados?: Array<{ titulo?: string; detalhe?: string }>
    telas?: string[]
    video?: { key?: string | null; nomeArquivo?: string | null; tamanho?: number | null; duracaoSegundos?: number | null } | null
    quadroKey?: string | null
    capa?: { key?: string | null; origem?: "video" | "enviada" | null } | null
    capitulos?: Array<{ titulo: string; inicioSegundos: number }>
    status: LessonStatusValue
}

export interface CourseStats {
    aulasPublicadas: number
    aulasTotal: number
    duracaoSegundos: number
    firstPublishedCoverKey: string | null
}

export interface CategoryRef {
    nome: string
    ativa: boolean
}

export async function toCourseListItem(row: CourseRow, stats: CourseStats, category: CategoryRef | undefined): Promise<CourseListItemDto> {
    const coverKey = row.capa?.key ?? stats.firstPublishedCoverKey
    return {
        id: idOf(row._id),
        slug: row.slug,
        titulo: row.titulo,
        descricao: row.descricao ?? "",
        categoriaId: idOf(row.categoriaId),
        categoriaNome: category?.nome ?? "",
        categoriaAtiva: category?.ativa ?? false,
        icone: row.icone ?? "",
        boasVindas: Boolean(row.boasVindas),
        status: row.status,
        ordem: row.ordem,
        capaUrl: await signedUrl(coverKey),
        capaEnviada: Boolean(row.capa?.key),
        aulasPublicadas: stats.aulasPublicadas,
        aulasTotal: stats.aulasTotal,
        duracaoSegundos: stats.duracaoSegundos,
        empresas: { todas: row.empresas?.todas !== false, ids: (row.empresas?.ids ?? []).map(idOf) },
        perfis: (row.perfis ?? []).map(idOf),
        excecoes: (row.excecoes ?? []).map((item) => ({ empresaId: idOf(item.empresaId), perfilId: idOf(item.perfilId) })),
    }
}

export async function toCourseDetail(item: CourseListItemDto, other: CourseDetailDto["outroBoasVindas"], temProgresso: boolean): Promise<CourseDetailDto> {
    return { ...item, outroBoasVindas: other, temProgresso }
}

/** `viewers` já conhecido (lista); ausente = consulta a contagem de pessoas com progresso. */
export async function toLessonDto(row: LessonRow, viewers?: number): Promise<LessonDto> {
    const pessoasComProgresso = viewers ?? (await LearningProgress.countDocuments({ aulaId: row._id }))
    const video = row.video?.key
        ? { nomeArquivo: row.video.nomeArquivo ?? "", tamanho: row.video.tamanho ?? 0, duracaoSegundos: row.video.duracaoSegundos ?? 0 }
        : null
    const [videoUrl, capaUrl] = await Promise.all([signedUrl(row.video?.key), signedUrl(row.capa?.key ?? row.quadroKey)])
    return {
        id: idOf(row._id),
        cursoId: idOf(row.cursoId),
        ordem: row.ordem,
        titulo: row.titulo ?? "",
        descricao: row.descricao ?? "",
        aprendizados: (row.aprendizados ?? []).map((item) => ({ titulo: item.titulo ?? "", detalhe: item.detalhe ?? "" })),
        telas: row.telas ?? [],
        video,
        videoUrl,
        capaUrl,
        capaOrigem: row.capa?.key ? (row.capa.origem ?? "video") : row.quadroKey ? "video" : null,
        capitulos: [...(row.capitulos ?? [])].sort((a, b) => a.inicioSegundos - b.inicioSegundos).map((c) => ({ titulo: c.titulo, inicioSegundos: c.inicioSegundos })),
        status: row.status,
        pessoasComProgresso,
    }
}
