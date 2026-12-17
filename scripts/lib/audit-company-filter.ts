/**
 * Empresa do filtro de auditoria por conversa (`scripts/assistant-audit-by-session.ts`). Slug e id são opções
 * separadas: um slug pode ter o formato de um id (24 caracteres hexadecimais), então `--empresa` é SEMPRE slug e
 * `--empresa-id` é SEMPRE id. Módulo puro (o acesso ao banco entra por `findIdBySlug`).
 */

const OBJECT_ID = /^[a-f0-9]{24}$/i

export class AuditCompanyFilterError extends Error {}

export async function auditCompanyId(args: { empresa?: string; "empresa-id"?: string }, findIdBySlug: (slug: string) => Promise<string | null>): Promise<string | null> {
    const hasSlug = args.empresa !== undefined
    const hasId = args["empresa-id"] !== undefined
    const slug = args.empresa?.trim()
    const id = args["empresa-id"]?.trim()
    if (hasSlug && hasId) throw new AuditCompanyFilterError("Use --empresa (slug) ou --empresa-id, não os dois.")
    // Opção presente e vazia (ex.: variável de ambiente em branco) é erro: nunca vira consulta sem o filtro pedido.
    if (hasId && !id) throw new AuditCompanyFilterError("--empresa-id foi informado sem valor.")
    if (hasSlug && !slug) throw new AuditCompanyFilterError("--empresa foi informado sem valor.")
    if (id) {
        if (!OBJECT_ID.test(id)) throw new AuditCompanyFilterError(`Id de empresa inválido em --empresa-id: ${id}`)
        return id.toLowerCase()
    }
    if (!slug) return null
    const found = await findIdBySlug(slug)
    if (!found) throw new AuditCompanyFilterError(`Empresa não encontrada pelo slug: ${slug}`)
    return found
}

export type AuditCommand = { kind: "listar"; limit: number; email: string | null } | { kind: "sessao"; sessao: string }

/**
 * O que o script vai fazer, validado ANTES de conectar ao banco. Opção presente sem valor é erro (nunca vira padrão
 * nem "sem filtro"); `--conversas` exige um inteiro de 1 a 100.
 */
export function auditCommandOf(args: Readonly<Record<string, string | undefined>>): AuditCommand {
    for (const name of ["sessao", "conversas", "entidade", "desde", "email"]) {
        if (args[name] !== undefined && !args[name]!.trim()) throw new AuditCompanyFilterError(`--${name} foi informado sem valor.`)
    }
    if (args.sessao !== undefined) return { kind: "sessao", sessao: args.sessao.trim() }
    if (args.conversas === undefined) throw new AuditCompanyFilterError("Informe --sessao <id da conversa> ou --conversas <quantidade>.")
    const limit = Number(args.conversas.trim())
    if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw new AuditCompanyFilterError(`--conversas precisa ser um número inteiro de 1 a 100: ${args.conversas}`)
    return { kind: "listar", limit, email: args.email?.trim() || null }
}
