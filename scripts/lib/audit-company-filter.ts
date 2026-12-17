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
