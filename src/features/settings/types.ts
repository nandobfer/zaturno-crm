/** DTOs dos templates do WhatsApp (seguros para o cliente). */

export type TemplateStatusDto =
    | "PENDING"
    | "APPROVED"
    | "REJECTED"
    | "PAUSED"
    | "DISABLED"
    | "IN_APPEAL"
    | "PENDING_DELETION"
    | "DELETED"
    | "ARCHIVED"
    | "LIMIT_EXCEEDED"
    | "UNKNOWN"

export type TemplateHeaderDto =
    | { format: "TEXT"; text: string; examples?: Record<string, string> }
    | { format: "IMAGE" | "VIDEO" | "DOCUMENT"; exampleUrl?: string }

export type TemplateButtonDto =
    | { type: "QUICK_REPLY"; text: string }
    | { type: "URL"; text: string; url: string; example?: string }
    | { type: "PHONE_NUMBER"; text: string; phoneNumber: string }
    | { type: "COPY_CODE"; example: string }
    | { type: "OTP"; text: string }

/** Por que a empresa não pode editar/excluir (ou `null` quando pode). */
export type TemplateLockReason = "external" | "other_company" | "status" | null

export interface WhatsAppTemplateDto {
    templateId: string
    wabaId: string
    isGlobalWaba: boolean
    name: string
    language: string
    category: "MARKETING" | "UTILITY" | "AUTHENTICATION"
    status: TemplateStatusDto
    rejectedReason: string | null
    qualityScore: "GREEN" | "YELLOW" | "RED" | "UNKNOWN" | null
    header: TemplateHeaderDto | null
    body: { text: string; examples?: Record<string, string> }
    footer: string | null
    buttons: TemplateButtonDto[]
    updatedAt: string
    /** A empresa criou este template pelo CRM. */
    ownedByCompany: boolean
    /** Editar: dono + status aceito pela Meta. */
    canEdit: boolean
    /** Excluir: dono. */
    canDelete: boolean
    lockReason: TemplateLockReason
}

export interface WhatsAppTemplateListDto {
    registrationId: string
    isGlobalWaba: boolean
    templates: WhatsAppTemplateDto[]
    lastSyncedAt: string | null
    syncError: string | null
}

/** Recusa (422) de criação/edição: erros por campo do formulário. */
export interface TemplateRejectionDetails {
    fieldErrors: Array<{ field: string; reason: string }>
}

export interface TemplateMediaUploadUrlDto {
    uploadUrl: string
    key: string
}

export interface TemplateMediaDto {
    mediaHandle: string
    previewUrl: string | null
}
