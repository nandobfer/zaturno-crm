import { dbConnect } from "@/lib/db"
import { LearningCategory } from "@/lib/db/models/LearningCategory"
import { LearningCourse } from "@/lib/db/models/LearningCourse"
import { DomainError, fieldDomainError } from "@/lib/auth/company-route"
import { normalizeText } from "@/lib/text/search"
import { MSG } from "../constants"
import type { CategoryCreateInput, CategoryUpdateInput } from "../schemas/learning.schema"
import { assertObjectId, audit, idOf, isDuplicateKey, publishLearningEvent, type Actor } from "./shared"

export interface CategoryDto {
    id: string
    nome: string
    ativa: boolean
    cursosCount: number
}

export const normalizeCategoryName = (nome: string) => normalizeText(nome)

type Row = { _id: unknown; nome: string; ativa: boolean }

const toDto = (row: Row, cursosCount: number): CategoryDto => ({ id: idOf(row._id), nome: row.nome, ativa: row.ativa, cursosCount })

async function countsByCategory(): Promise<Map<string, number>> {
    const rows = await LearningCourse.aggregate<{ _id: unknown; total: number }>([{ $group: { _id: "$categoriaId", total: { $sum: 1 } } }])
    return new Map(rows.map((row) => [idOf(row._id), row.total]))
}

export async function listCategories(): Promise<CategoryDto[]> {
    await dbConnect()
    const [rows, counts] = await Promise.all([LearningCategory.find().sort({ createdAt: 1, _id: 1 }).lean() as unknown as Promise<Row[]>, countsByCategory()])
    return rows.map((row) => toDto(row, counts.get(idOf(row._id)) ?? 0))
}

async function assertNameFree(nomeNormalizado: string, exceptId?: string) {
    const clash = (await LearningCategory.findOne({ nomeNormalizado }).lean()) as { _id: unknown } | null
    if (clash && idOf(clash._id) !== exceptId) throw fieldDomainError(409, MSG.categoryExists, "CATEGORY_EXISTS", "nome")
}

export async function createCategory(input: CategoryCreateInput, actor: Actor): Promise<CategoryDto> {
    await dbConnect()
    const nomeNormalizado = normalizeCategoryName(input.nome)
    await assertNameFree(nomeNormalizado)
    let created: Row & { _id: unknown }
    try {
        created = (await LearningCategory.create({ nome: input.nome, nomeNormalizado, ativa: true })) as unknown as Row
    } catch (error) {
        if (isDuplicateKey(error)) throw fieldDomainError(409, MSG.categoryExists, "CATEGORY_EXISTS", "nome")
        throw error
    }
    await audit(actor, "CategoriaAprender", idOf(created._id), "CRIAR", undefined, { nome: created.nome, ativa: true })
    await publishLearningEvent({ tipo: "categoria" })
    return toDto(created, 0)
}

export async function updateCategory(id: string, input: CategoryUpdateInput, actor: Actor): Promise<CategoryDto> {
    assertObjectId(id)
    await dbConnect()
    const current = (await LearningCategory.findById(id)) as unknown as (Row & { set(path: string, value: unknown): void; save(): Promise<unknown> }) | null
    if (!current) throw new DomainError(404, "Categoria não encontrada", "CATEGORY_NOT_FOUND")
    const antes = { nome: current.nome, ativa: current.ativa }
    if (input.nome !== undefined && input.nome !== current.nome) {
        const nomeNormalizado = normalizeCategoryName(input.nome)
        await assertNameFree(nomeNormalizado, id)
        current.set("nome", input.nome)
        current.set("nomeNormalizado", nomeNormalizado)
    }
    if (input.ativa !== undefined) current.set("ativa", input.ativa)
    try {
        await current.save()
    } catch (error) {
        if (isDuplicateKey(error)) throw fieldDomainError(409, MSG.categoryExists, "CATEGORY_EXISTS", "nome")
        throw error
    }
    await audit(actor, "CategoriaAprender", id, "ATUALIZAR", antes, { nome: current.nome, ativa: current.ativa })
    await publishLearningEvent({ tipo: "categoria" })
    const counts = await countsByCategory()
    return toDto(current, counts.get(id) ?? 0)
}
