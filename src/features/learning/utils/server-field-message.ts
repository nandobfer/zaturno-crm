import axios from "axios"

/** Mensagem do erro de UM campo devolvida pelo servidor (`details.fieldErrors`), ou `null`. */
export function serverFieldMessage(error: unknown, field: string): string | null {
    if (!axios.isAxiosError(error)) return null
    const details = (error.response?.data as { details?: { fieldErrors?: Array<{ field: string; reason: string }> } } | undefined)?.details
    return details?.fieldErrors?.find((item) => item.field === field)?.reason ?? null
}
