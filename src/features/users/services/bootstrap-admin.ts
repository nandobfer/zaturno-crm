import { dbConnect } from "@/lib/db"
import { User } from "@/lib/db/models/User"
import { Role } from "@/lib/db/models/Role"
import { Company } from "@/lib/db/models/Company"
import { Branch } from "@/lib/db/models/Branch"
import { Region } from "@/lib/db/models/Region"
import { recordAudit } from "@/lib/audit/record"
import { createAuditContext } from "@/lib/db/plugins/audit.plugin"
import { buildCrmAssignment, companyLinksOf, parseCrmAssignment } from "@/lib/auth/assignment"
import { createMongoAssignmentStore } from "@/lib/auth/assignment-store"
import { ADMIN_ROLE_SLUG } from "@/lib/permissions/bootstrap-roles"
import { normalizePhone } from "@/features/clients/utils/phone"
import { hashPassword } from "@/lib/auth/password"
import { PASSWORD_MIN_LENGTH } from "@/features/auth/schemas"
import { newAccountIds } from "./account-admin"

/**
 * Criação do administrador inicial (sem webhook e sem "primeiro usuário vira admin").
 * Idempotente: pode rodar de novo para o mesmo e-mail (reaproveita o perfil, mantém os
 * cargos/vínculos existentes e só ACRESCENTA o Administrador e a empresa informada).
 *
 * Usado pelo CLI `scripts/bootstrap-admin.ts` (executado com `npx tsx`, sem script no package.json).
 * `provisionUser` é o mesmo fluxo para qualquer perfil (`scripts/cadastrar-usuario.ts`): conta + perfil no
 * Mongo (pelo e-mail; na criação `authId = String(_id)` e a senha vira `senhaHash`) e atribuição em
 * `users.atribuicao`. A senha é obrigatória para criar; de quem já existe, só é redefinida quando
 * informada de propósito (`senha`) — rodar de novo sem senha não troca a senha.
 */

export interface BootstrapAdminInput {
    email: string
    firstName?: string
    lastName?: string
    /** Celular com DDD (WhatsApp). Obrigatório para criar a conta; quem já existe só tem o do CRM atualizado. */
    telefone?: string
    /** Slug de uma empresa existente para já vincular o admin. */
    companySlug?: string
    /** Senha do login (mín. 8). Obrigatória para criar; em usuário existente, redefine a senha. */
    senha?: string
}

export interface BootstrapAdminResult {
    authId: string
    userId: string
    /** O perfil foi criado nesta execução (não existia usuário com o e-mail). */
    created: boolean
    /** A senha de um usuário que já existia foi redefinida (`senha` informada). */
    passwordReset: boolean
    companyLinked: string | null
}

export interface ProvisionUserInput extends BootstrapAdminInput {
    /** Slug ou nome do perfil (cargo). */
    role: string
    /** Códigos das filiais da empresa informada (exige `companySlug`). */
    branchCodes?: string[]
    /** Vincula todas as regionais e todas as filiais da empresa (exige `companySlug`). */
    allBranches?: boolean
    /** Registrado na auditoria. */
    origem: string
}

export interface ProvisionUserResult extends BootstrapAdminResult {
    roleName: string
    /** Filiais e regionais vinculadas nesta execução. */
    linkedBranches: number
    linkedRegions: number
    /** O perfil restringe por filial e o vínculo ficou sem filial: o usuário não verá dados. */
    branchScopeEmpty: boolean
}

export class BootstrapAdminError extends Error {}

/**
 * Troca o host do `MONGODB_URI` (ex.: `devteam-mongo` → `127.0.0.1` ao rodar o script fora do
 * Docker). Mantém usuário/senha, porta (se o novo host não trouxer uma), banco e opções, e força
 * `directConnection=true`: fora da rede do Docker os nomes dos membros do replica set não resolvem.
 */
export function replaceMongoHost(uri: string, host: string): string {
    const newHost = host.trim()
    if (!newHost || /[/?@,\s]/.test(newHost)) throw new BootstrapAdminError("--mongohost inválido (use host ou host:porta)")
    const match = uri.match(/^(mongodb(\+srv)?:\/\/)(?:([^@/]*)@)?([^/?]+)(\/[^?]*)?(\?.*)?$/)
    if (!match) throw new BootstrapAdminError("MONGODB_URI inválido")
    const [, , srv, credentials, hosts, path = "/", query = ""] = match
    if (srv) throw new BootstrapAdminError("--mongohost não se aplica a URI mongodb+srv")

    const oldPort = hosts!.split(",")[0]!.match(/:(\d+)$/)?.[1]
    const hostWithPort = /:\d+$/.test(newHost) || !oldPort ? newHost : `${newHost}:${oldPort}`
    const params = new URLSearchParams(query.replace(/^\?/, ""))
    params.set("directConnection", "true")
    return `mongodb://${credentials ? `${credentials}@` : ""}${hostWithPort}${path}?${params.toString()}`
}

export function bootstrapAdmin(input: BootstrapAdminInput): Promise<BootstrapAdminResult> {
    return provisionUser({ ...input, role: ADMIN_ROLE_SLUG, origem: "bootstrap-admin" })
}

/** Já existe usuário com o e-mail? (os CLIs só perguntam nome e celular para usuário novo). */
export async function profileExists(email: string): Promise<boolean> {
    await dbConnect()
    return Boolean(await User.exists({ email: email.trim().toLowerCase() }))
}

const escapeRegex = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")

/**
 * Cadastra (ou completa) um usuário: perfil no Mongo (pelo e-mail) e, na atribuição (`users.atribuicao`),
 * o perfil e o vínculo com a empresa/filiais — ACRESCENTADOS ao que ele já tiver.
 */
export async function provisionUser(input: ProvisionUserInput): Promise<ProvisionUserResult> {
    const email = input.email.trim().toLowerCase()
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new BootstrapAdminError("E-mail inválido")
    const branchCodes = [...new Set((input.branchCodes ?? []).map((code) => code.trim().toUpperCase()).filter(Boolean))]
    if ((branchCodes.length || input.allBranches) && !input.companySlug) throw new BootstrapAdminError("Informe a empresa das filiais")
    const phone = input.telefone?.trim() ? normalizePhone(input.telefone) : null
    if (phone && !phone.whatsappValido) throw new BootstrapAdminError("Celular inválido: informe com DDD (WhatsApp)")
    const telefone = phone?.e164 ?? null
    const senha = input.senha ?? ""
    if (senha && senha.length < PASSWORD_MIN_LENGTH) throw new BootstrapAdminError(`A senha precisa ter no mínimo ${PASSWORD_MIN_LENGTH} caracteres`)

    await dbConnect() // roda as migrações: garante os cargos iniciais
    const roleRef = input.role.trim()
    const role = await Role.findOne({ companyId: null, $or: [{ slug: roleRef.toLowerCase() }, { nome: new RegExp(`^${escapeRegex(roleRef)}$`, "i") }] }).lean()
    if (!role) throw new BootstrapAdminError(`Perfil "${roleRef}" não encontrado`)
    if (role.ativo === false) throw new BootstrapAdminError(`Perfil "${role.nome}" está inativo`)

    const company = input.companySlug ? await Company.findOne({ slug: input.companySlug.trim().toLowerCase() }).lean() : null
    if (input.companySlug && !company) throw new BootstrapAdminError(`Empresa "${input.companySlug}" não encontrada`)
    const companyId = company ? String(company._id) : null

    const branches = input.allBranches
        ? await Branch.find({ companyId }).select("_id codigo").lean()
        : branchCodes.length
          ? await Branch.find({ companyId, codigo: { $in: branchCodes } }).select("_id codigo").lean()
          : []
    const regions = input.allBranches ? await Region.find({ companyId }).select("_id").lean() : []
    const missing = branchCodes.filter((code) => !branches.some((branch) => branch.codigo === code))
    if (missing.length) throw new BootstrapAdminError(`Filial(is) não encontrada(s) na empresa: ${missing.join(", ")}`)

    const existing = await User.findOne({ email }).select("_id authId nome").lean()
    const created = !existing
    if (created) {
        if (!input.firstName) throw new BootstrapAdminError("Informe o nome para criar o usuário")
        if (!telefone) throw new BootstrapAdminError("Informe o celular com DDD para criar o usuário")
        if (!senha) throw new BootstrapAdminError("Informe a senha para criar o usuário")
    }
    const senhaHash = senha ? await hashPassword(senha) : null
    const nome = [input.firstName, input.lastName].filter(Boolean).join(" ").trim() || existing?.nome || email

    // Perfil pelo e-mail. Na criação, conta = perfil (`authId = String(_id)`) com a senha; de quem já
    // existe, a senha só muda quando informada.
    const ids = newAccountIds()
    const profile = await User.findOneAndUpdate(
        { email },
        {
            $set: { email, nome, ativo: true, ...(telefone ? { telefone } : {}), ...(senhaHash && !created ? { senhaHash } : {}) },
            $setOnInsert: { ...ids, ...(created ? { senhaHash } : {}) },
            _auditContext: createAuditContext("system-bootstrap"),
        },
        { returnDocument: "after", upsert: true, setDefaultsOnInsert: true },
    ).lean()
    const authId = profile!.authId
    const store = createMongoAssignmentStore()

    // Atribuição: acrescenta o perfil, a empresa e as filiais, preservando o que já existe.
    const current = parseCrmAssignment(await store.get(authId))
    const links = companyLinksOf(current)
    const branchIds = branches.map((branch) => String(branch._id))
    const regionIds = regions.map((region) => String(region._id))
    const nextLinks = !companyId
        ? links
        : links.some((link) => link.companyId === companyId)
          ? links.map((link) =>
                link.companyId === companyId
                    ? { ...link, filiais: [...new Set([...link.filiais, ...branchIds])], regionais: [...new Set([...link.regionais, ...regionIds])] }
                    : link,
            )
          : [...links, { companyId, filiais: branchIds, regionais: regionIds }]
    const next = buildCrmAssignment([...current.roles, String(role._id)], nextLinks)
    await store.set(authId, next)

    await recordAudit({
        userId: "system-bootstrap",
        entidade: "Usuario",
        entidadeId: String(profile!._id),
        acao: created ? "CRIAR" : "ATUALIZAR",
        antes: created ? undefined : { cargos: [...current.roles].sort() },
        depois: {
            email,
            cargos: [...next.roles].sort(),
            empresa: companyId,
            filiais: branchIds,
            regionais: regionIds,
            origem: input.origem,
            // Só o fato; nunca a senha nem o hash.
            ...(created ? { senhaInicial: true } : senhaHash ? { senhaRedefinida: true } : {}),
        },
    })

    const link = companyLinksOf(next).find((item) => item.companyId === companyId)
    return {
        authId,
        userId: String(profile!._id),
        created,
        passwordReset: !created && Boolean(senhaHash),
        companyLinked: companyId,
        roleName: role.nome,
        linkedBranches: branchIds.length,
        linkedRegions: regionIds.length,
        branchScopeEmpty: Boolean(link) && (role.escopos ?? []).includes("filial") && !link!.filiais.length && !link!.regionais.length,
    }
}
