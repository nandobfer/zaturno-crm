/**
 * Nome do cliente por tipo de pessoa (ZC-43), regra pura usada pelo schema (formulário, API e MCP), pela edição no
 * servidor e pela importação. Pessoa física: nome completo (em `razaoSocial`) obrigatório. Pessoa jurídica: razão
 * social OU nome fantasia; sem razão social, a fantasia é gravada também em `razaoSocial`, que segue sendo o nome do
 * cliente em todas as telas.
 */

export const CLIENT_NAME_PJ_REQUIRED = "Informe a razão social ou o nome fantasia"
export const CLIENT_NAME_PF_REQUIRED = "Informe o nome completo"
export const CLIENT_NAME_MIN = 2
const MIN_MESSAGE = `Informe ao menos ${CLIENT_NAME_MIN} caracteres`

export interface ClientNameInput {
    tipoPessoa: "pf" | "pj"
    razaoSocial?: string | null
    nomeFantasia?: string | null
}

export interface ClientNameIssue {
    field: "razaoSocial" | "nomeFantasia"
    message: string
}

const clean = (value: string | null | undefined) => (value ?? "").trim()

/** Erros de nome por campo; lista vazia = nome válido. */
export function clientNameIssues(input: ClientNameInput): ClientNameIssue[] {
    const razao = clean(input.razaoSocial)
    if (input.tipoPessoa === "pf") return razao ? [] : [{ field: "razaoSocial", message: CLIENT_NAME_PF_REQUIRED }]
    const fantasia = clean(input.nomeFantasia)
    if (!razao && !fantasia) {
        return [
            { field: "razaoSocial", message: CLIENT_NAME_PJ_REQUIRED },
            { field: "nomeFantasia", message: CLIENT_NAME_PJ_REQUIRED },
        ]
    }
    // A fantasia vira o nome do cliente: vale o mesmo mínimo da razão social.
    if (!razao && fantasia.length < CLIENT_NAME_MIN) return [{ field: "nomeFantasia", message: MIN_MESSAGE }]
    return []
}

/** A `razaoSocial` gravada é a cópia da fantasia (PJ sem razão social informada): marca `razaoSocialDaFantasia`. */
export function nameFromFantasia(input: ClientNameInput): boolean {
    return input.tipoPessoa === "pj" && !clean(input.razaoSocial) && Boolean(clean(input.nomeFantasia))
}

/** `razaoSocial` gravada: a informada ou, na pessoa jurídica sem ela, o nome fantasia. */
export function resolveClientName(input: ClientNameInput): string {
    const razao = clean(input.razaoSocial)
    if (razao || input.tipoPessoa === "pf") return razao
    return clean(input.nomeFantasia)
}
