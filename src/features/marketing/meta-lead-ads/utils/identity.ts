import { createHmac } from "crypto"
import { deriveSubkey, SecretBoxKeyError } from "@/lib/crypto/secretBox"

export interface SubmissionIdentity {
    companyId: string
    pageId: string
    formId: string
    leadgenId: string
}

/**
 * Chave que reconhece a mesma submissão na mesma empresa, sem guardar o id em claro. Usa os ids da Meta, e não os dos
 * nossos cadastros: desconectar e reconectar a página não muda a chave.
 */
export function submissionKey({ companyId, pageId, formId, leadgenId }: SubmissionIdentity): string {
    const key = deriveSubkey("marketing-meta-lead-ads")
    if (!key) throw new SecretBoxKeyError("INTEGRATIONS_ENCRYPTION_KEY não definida")
    return createHmac("sha256", key).update(JSON.stringify([companyId, pageId, formId, leadgenId])).digest("hex")
}
