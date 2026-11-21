import axios from "axios"
import type { WhatsAppNumberFormInput } from "@/features/whatsapp/numbers/schemas"

type NumberField = Exclude<keyof WhatsAppNumberFormInput, "confirmarTroca">
const NUMBER_FIELDS: readonly NumberField[] = ["wabaId", "phoneNumberId", "appId", "accessToken", "appSecret", "twoStepPin"]

/** Campo apontado pela Meta (ou pelo servidor) ao recusar o cadastro (422 com `details.fieldErrors[].field`). */
export function rejectedField(error: unknown): NumberField | undefined {
    if (!axios.isAxiosError(error) || error.response?.status !== 422) return undefined
    const details = (error.response.data as { details?: { fieldErrors?: Array<{ field?: string }> } } | undefined)?.details
    const field = details?.fieldErrors?.[0]?.field
    return NUMBER_FIELDS.find((item) => item === field)
}
