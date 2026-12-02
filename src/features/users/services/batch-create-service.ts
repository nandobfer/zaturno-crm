import { assertUsersFit, notifyTotalChanged } from "@/features/company-plan/services/plan-limits"
import { randomUUID } from "node:crypto"
import { dbConnect } from "@/lib/db"
import { User } from "@/lib/db/models/User"
import { recordAudit } from "@/lib/audit/record"
import { DomainError } from "@/lib/auth/company-route"
import type { AuthContext } from "@/lib/auth/context"
import { buildCrmAssignment, companyLinksOf, type CompanyLink } from "@/lib/auth/assignment"
import { logger } from "@/lib/logger"
import { generateTemporaryPassword } from "@/lib/auth/password"
import type { BatchCreateInput, BatchRetryInput } from "../schemas"
import {
    BATCH_CREATE_LIMIT,
    countByStatus,
    parseBatchList,
    validateBatchLines,
    type BatchCreateRow,
    type BatchCreateStatus,
} from "../utils/batch-create-parser"
import { assertInviteAvailable, createAccountWithProfile, inviterOf, resolveRoles, snapshot, validateCompanyLinks } from "./user-admin-service"
import { inviteAccountsInBackground, notifyAccountsCreatedInBackground, type CreatedAccount } from "@/features/auth/services/account-invites"

/**
 * Cadastro em lote (#246, criação direta desde o #297): os mesmos acessos (perfis +
 * empresas/filiais/regionais) para uma lista de pessoas com nome, e-mail e celular.
 *
 * - Os acessos são validados UMA vez, antes de qualquer linha: perfil acima do de quem cadastra ou
 *   vínculo inválido atingiria a lista inteira.
 * - A revisão não grava nada; o envio classifica tudo de novo (a revisão pode ter envelhecido).
 * - Cada pessoa segue a regra do cadastro individual (`createAccountWithProfile`): conta, perfil e
 *   atribuição, com uma SENHA TEMPORÁRIA aleatória por pessoa. A senha volta só nesta resposta (exibida
 *   uma única vez ao administrador): não é guardada em texto puro, auditada, registrada no log nem enviada.
 * - ZC-82, acesso `convite`: as contas nascem SEM senha e os convites por e-mail saem em segundo plano, depois da
 *   resposta (200 envios não cabem numa requisição), poucos por vez. Quem não recebeu fica "Aguardando definir
 *   senha" na lista, com "Reenviar convite". Convite indisponível → 409 antes de criar qualquer conta.
 */

/** Pessoas cadastradas ao mesmo tempo. */
export const BATCH_CONCURRENCY = 5

export interface BatchReviewDto {
    linhas: BatchCreateRow[]
    contagem: Record<BatchCreateStatus, number>
    limite: number
}

export interface BatchIgnoredDto {
    linha: number
    original: string
    motivo: string
}

/** Pessoa que não foi cadastrada (recusa ou falha): volta inteira para o "Tentar de novo". */
export interface BatchFailureDto {
    nome: string
    email: string
    telefone: string
    motivo: string
}

/** Usuário criado no lote, com a senha temporária (só nesta resposta) ou o convite em envio (ZC-82). */
export interface BatchCreatedDto {
    email: string
    /** `null` no acesso por convite. */
    senhaTemporaria: string | null
    /** Convite por e-mail em envio (segundo plano). */
    convite: boolean
}

export interface BatchCreateResult {
    /** Usuários criados, com a senha temporária de cada um. */
    criados: BatchCreatedDto[]
    falhos: BatchFailureDto[]
}

export interface BatchResultDto extends BatchCreateResult {
    lote: string
    ignorados: BatchIgnoredDto[]
}

export interface BatchRetryDto extends BatchCreateResult {
    /** Já estavam no CRM (cadastradas entre o envio e o "Tentar de novo"). */
    jaCadastrados: string[]
}

const ALREADY_REGISTERED = "Já cadastrado no CRM. Edite pela ficha do usuário"

async function validateAccess(input: Pick<BatchCreateInput, "cargos" | "empresas" | "acesso">, caller: AuthContext) {
    await validateCompanyLinks(input.empresas)
    await assertInviteAvailable(input.acesso)
    const cargos = (await resolveRoles(caller, input.cargos, [])) ?? []
    if (cargos.length === 0) throw new DomainError(400, "Escolha ao menos um perfil", "NO_ROLES")
    return { cargos, locais: companyLinksOf(buildCrmAssignment([], input.empresas)) }
}

async function assertBatchFitsPlan(empresas: BatchCreateInput["empresas"], n: number) {
    if (n > 0) await assertUsersFit(empresas.map((link) => link.companyId), n, { batch: true })
}

function notifyUsersChanged(empresas: BatchCreateInput["empresas"], criados: number) {
    if (criados > 0) for (const link of empresas) notifyTotalChanged(link.companyId, "usuarios")
}

async function classify(texto: string): Promise<BatchCreateRow[]> {
    const rows = validateBatchLines(parseBatchList(texto))
    const emails = rows.filter((row) => row.situacao === "cadastrar").map((row) => row.email)
    if (emails.length > BATCH_CREATE_LIMIT) {
        throw new DomainError(400, `São ${emails.length} e-mails e o limite é ${BATCH_CREATE_LIMIT} por envio. Divida a lista.`, "BATCH_TOO_LARGE")
    }
    if (emails.length === 0) return rows
    const cadastrados = (await User.find({ email: { $in: emails } }).select("email").lean()) as unknown as { email: string }[]
    const naBase = new Set(cadastrados.map((user) => user.email))
    return rows.map((row): BatchCreateRow => (row.situacao === "cadastrar" && naBase.has(row.email) ? { ...row, situacao: "cadastrado", motivo: ALREADY_REGISTERED } : row))
}

/** A revisão: o que acontece com cada linha. Não grava nada. */
export async function reviewBatch(input: BatchCreateInput, caller: AuthContext): Promise<BatchReviewDto> {
    await dbConnect()
    await validateAccess(input, caller)
    const rows = await classify(input.texto)
    await assertBatchFitsPlan(input.empresas, rows.filter((row) => row.situacao === "cadastrar").length)
    return { linhas: rows, contagem: countByStatus(rows), limite: BATCH_CREATE_LIMIT }
}

const isDuplicateKey = (error: unknown) => (error as { code?: number }).code === 11000

/** Executa `fn` com no máximo `limit` itens ao mesmo tempo, na ordem da lista. */
async function runLimited<T>(items: readonly T[], limit: number, fn: (item: T) => Promise<void>): Promise<void> {
    let next = 0
    const worker = async () => {
        while (next < items.length) await fn(items[next++]!)
    }
    await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker))
}

interface Person {
    nome: string
    email: string
    telefone: string
    /** Linha da lista colada, para "Ficaram de fora" (o "Tentar de novo" não tem linha). */
    linha: number | null
    original: string
}

/** Cadastra cada pessoa como no cadastro individual. Não lança por pessoa: a recusa volta em `falhos` (com o motivo). */
async function createPeople(
    people: readonly Person[],
    access: { cargos: string[]; locais: CompanyLink[]; convite: boolean },
    caller: AuthContext,
    lote: string,
): Promise<BatchCreateResult & { ignorados: BatchIgnoredDto[] }> {
    const result: BatchCreateResult & { ignorados: BatchIgnoredDto[] } = { criados: [], falhos: [], ignorados: [] }
    const convidados: string[] = []
    const confirmar: CreatedAccount[] = []
    const assignment = buildCrmAssignment(access.cargos, access.locais)
    const fail = (person: Person, motivo: string) => {
        result.falhos.push({ nome: person.nome, email: person.email, telefone: person.telefone, motivo })
    }

    await runLimited(people, BATCH_CONCURRENCY, async (person) => {
        const senhaTemporaria = access.convite ? null : generateTemporaryPassword()
        const input = { nome: person.nome, email: person.email, telefone: person.telefone, ativo: true, senha: senhaTemporaria }
        const audit = (entidadeId: string) =>
            recordAudit({
                userId: caller.userId,
                authId: caller.authId,
                entidade: "Usuario",
                entidadeId,
                acao: "CRIAR",
                depois: { ...snapshot({ nome: person.nome, ativo: true, telefone: person.telefone }, access.cargos, access.locais), email: person.email, lote, ...(access.convite ? { convite: true } : { senhaTemporaria: true }) },
            })
        try {
            const row = await createAccountWithProfile(input, assignment, caller)
            result.criados.push({ email: person.email, senhaTemporaria, convite: access.convite })
            await audit(String(row._id))
            if (access.convite) convidados.push(row.authId)
            // Senha temporária: confirmação de cadastro depois do loop (a senha nunca vai no e-mail).
            else confirmar.push({ accountId: row.authId, nome: person.nome, email: person.email, actorId: caller.userId })
        } catch (error) {
            if (isDuplicateKey(error)) {
                result.ignorados.push({ linha: person.linha ?? 0, original: person.original, motivo: ALREADY_REGISTERED })
                return
            }
            if (!(error instanceof DomainError)) logger.error({ err: error, lote, linha: person.linha }, "[users] Falha ao cadastrar no lote")
            fail(person, error instanceof DomainError ? error.message : "Não foi possível cadastrar.")
        }
    })
    // Convites depois das contas e da auditoria, sem segurar a resposta.
    if (convidados.length > 0) void inviteAccountsInBackground(convidados, inviterOf(caller))
    if (confirmar.length > 0) void notifyAccountsCreatedInBackground(confirmar)
    return result
}

/** Cadastra de verdade, depois de classificar a lista de novo. */
export async function createBatch(input: BatchCreateInput, caller: AuthContext): Promise<BatchResultDto> {
    await dbConnect()
    const access = { ...(await validateAccess(input, caller)), convite: input.acesso === "convite" }
    const rows = await classify(input.texto)
    const lote = randomUUID()

    const ignorados: BatchIgnoredDto[] = rows
        .filter((row) => row.situacao === "invalido" || row.situacao === "repetido" || row.situacao === "cadastrado")
        .map((row) => ({ linha: row.linha, original: row.original, motivo: row.motivo ?? "" }))
    const people: Person[] = rows
        .filter((row) => row.situacao === "cadastrar")
        .map((row) => ({ nome: row.nome, email: row.email, telefone: row.telefone, linha: row.linha, original: row.original }))

    // Lote inteiro bloqueado quando passa do saldo de usuários do plano de alguma empresa (ZC-12, decisão do dono).
    await assertBatchFitsPlan(input.empresas, people.length)
    const result = await createPeople(people, access, caller, lote)
    notifyUsersChanged(input.empresas, result.criados.length)
    const resumo = { lote, by: caller.userId, criados: result.criados.length, falhos: result.falhos.length, ignorados: ignorados.length + result.ignorados.length }
    if (result.falhos.length > 0) logger.warn(resumo, "[users] Cadastro em lote com falhas")
    else logger.info(resumo, "[users] Cadastro em lote")

    const { ignorados: duplicados, ...rest } = result
    return { lote, ...rest, ignorados: [...ignorados, ...duplicados].sort((a, b) => a.linha - b.linha) }
}

/**
 * "Tentar de novo": cadastra de novo só quem falhou, com os mesmos acessos (revalidados).
 * Quem entrou no CRM nesse meio-tempo não é tocado (`jaCadastrados`).
 */
export async function retryBatch(input: BatchRetryInput, caller: AuthContext): Promise<BatchRetryDto> {
    await dbConnect()
    const access = { ...(await validateAccess(input, caller)), convite: input.acesso === "convite" }
    const emails = input.pessoas.map((person) => person.email)
    const cadastrados = (await User.find({ email: { $in: emails } }).select("email").lean()) as unknown as { email: string }[]
    const naBase = new Set(cadastrados.map((user) => user.email))
    const people: Person[] = input.pessoas
        .filter((person) => !naBase.has(person.email))
        .map((person) => ({ ...person, linha: null, original: person.email }))
    await assertBatchFitsPlan(input.empresas, people.length)
    const { ignorados, ...result } = await createPeople(people, access, caller, randomUUID())
    notifyUsersChanged(input.empresas, result.criados.length)
    logger.info({ by: caller.userId, criados: result.criados.length, falhos: result.falhos.length }, "[users] Cadastro em lote: tentar de novo")
    return { ...result, jaCadastrados: [...naBase, ...ignorados.map((item) => item.original)] }
}
