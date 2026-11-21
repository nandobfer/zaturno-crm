import { z } from "zod"
import { maxVariable, variableNumbers, variableTokens } from "../utils/template-variables"

/**
 * Formulário de template do WhatsApp — o MESMO schema no cliente (react-hook-form) e na API.
 * Replica as validações da Meta para o usuário ver o erro no campo enquanto digita. Idioma fixo `pt_BR`
 * e variáveis sempre numeradas (`{{1}}`, `{{2}}`...). Mensagens pt-BR.
 */

export const TEMPLATE_LANGUAGE = "pt_BR"

export const TEMPLATE_LIMITS = {
    name: 512,
    headerText: 60,
    body: 1024,
    footer: 60,
    buttons: 10,
    buttonText: 25,
    urlButtons: 2,
    phoneButtons: 1,
    copyCodeButtons: 1,
    copyCode: 15,
} as const

export const TEMPLATE_CATEGORIES = ["MARKETING", "UTILITY", "AUTHENTICATION"] as const
export type TemplateCategory = (typeof TEMPLATE_CATEGORIES)[number]

export const HEADER_TYPES = ["NONE", "TEXT", "IMAGE", "VIDEO", "DOCUMENT"] as const
export type HeaderType = (typeof HEADER_TYPES)[number]
export type MediaFormat = Exclude<HeaderType, "NONE" | "TEXT">
export const MEDIA_FORMATS: readonly MediaFormat[] = ["IMAGE", "VIDEO", "DOCUMENT"]

/** Arquivos aceitos pela Meta no exemplo do cabeçalho de mídia. */
export const MEDIA_RULES: Record<MediaFormat, { mimeTypes: readonly string[]; maxBytes: number; label: string; accept: string }> = {
    IMAGE: { mimeTypes: ["image/jpeg", "image/png"], maxBytes: 5 * 1024 * 1024, label: "JPG ou PNG até 5 MB", accept: ".jpg,.jpeg,.png" },
    VIDEO: { mimeTypes: ["video/mp4"], maxBytes: 16 * 1024 * 1024, label: "MP4 até 16 MB", accept: ".mp4" },
    DOCUMENT: { mimeTypes: ["application/pdf"], maxBytes: 100 * 1024 * 1024, label: "PDF até 100 MB", accept: ".pdf" },
}

export const BUTTON_TYPES = ["QUICK_REPLY", "URL", "PHONE_NUMBER", "COPY_CODE"] as const
export type TemplateButtonType = (typeof BUTTON_TYPES)[number]

const buttonSchema = z.object({
    /** Só para ordenar na tela (não vai à Meta). */
    id: z.string().optional(),
    type: z.enum(BUTTON_TYPES),
    text: z.string().default(""),
    url: z.string().default(""),
    urlExample: z.string().default(""),
    phoneNumber: z.string().default(""),
    example: z.string().default(""),
})

const headerMediaSchema = z
    .object({
        mediaHandle: z.string().default(""),
        fileName: z.string().default(""),
        mimeType: z.string().default(""),
        /** Só para a prévia (URL assinada do arquivo ou exemplo guardado pela Meta). */
        previewUrl: z.string().nullable().default(null),
    })
    .nullable()
    .default(null)

export const templateFormSchema = z
    .object({
        name: z
            .string()
            .trim()
            .min(1, "Nome: obrigatório")
            .max(TEMPLATE_LIMITS.name, `Nome: até ${TEMPLATE_LIMITS.name} caracteres`)
            .regex(/^[a-z0-9_]+$/, "Nome: use só letras minúsculas, números e _"),
        category: z.enum(TEMPLATE_CATEGORIES, { message: "Escolha a categoria" }),
        headerType: z.enum(HEADER_TYPES).default("NONE"),
        headerText: z.string().default(""),
        headerExample: z.string().default(""),
        headerMedia: headerMediaSchema,
        body: z.string().default(""),
        bodyExamples: z.array(z.string().nullish().transform((value) => value ?? "")).default([]),
        footer: z.string().default(""),
        buttons: z.array(buttonSchema).default([]),
        /**
         * Autenticação: corpo, rodapé e botão têm texto fixo da Meta (código de verificação). O CRM só
         * escolhe a recomendação de segurança, a validade do código e o texto do botão de copiar.
         */
        authSecurityRecommendation: z.boolean().default(true),
        authCodeExpirationMinutes: z.number().int().min(1, "Validade: de 1 a 90 minutos").max(90, "Validade: de 1 a 90 minutos").nullable().default(null),
        authButtonText: z.string().default("Copiar código"),
    })
    .superRefine((value, ctx) => {
        const issue = (path: (string | number)[], message: string) => ctx.addIssue({ code: "custom", path, message })

        if (value.category === "AUTHENTICATION") {
            if (!value.authButtonText.trim()) issue(["authButtonText"], "Informe o texto do botão")
            else if (value.authButtonText.length > TEMPLATE_LIMITS.buttonText) issue(["authButtonText"], `Até ${TEMPLATE_LIMITS.buttonText} caracteres`)
            return
        }

        // Cabeçalho
        if (value.headerType === "TEXT") {
            const text = value.headerText.trim()
            if (!text) issue(["headerText"], "Cabeçalho: informe o texto")
            if (value.headerText.length > TEMPLATE_LIMITS.headerText) issue(["headerText"], `Cabeçalho: até ${TEMPLATE_LIMITS.headerText} caracteres`)
            const tokens = variableTokens(value.headerText)
            if (tokens.length > 1) issue(["headerText"], "Cabeçalho: no máximo uma variável")
            else if (tokens.length === 1 && tokens[0] !== "1") issue(["headerText"], "Cabeçalho: use a variável {{1}}")
            else if (tokens.length === 1 && !value.headerExample.trim()) issue(["headerExample"], "Informe o exemplo da variável do cabeçalho")
        }
        if (MEDIA_FORMATS.includes(value.headerType as MediaFormat) && !value.headerMedia?.mediaHandle) {
            issue(["headerMedia"], "Envie o arquivo de exemplo do cabeçalho")
        }

        // Corpo
        const body = value.body.trim()
        if (!body) issue(["body"], "Corpo: obrigatório")
        if (value.body.length > TEMPLATE_LIMITS.body) issue(["body"], `Corpo: até ${TEMPLATE_LIMITS.body} caracteres`)
        const tokens = variableTokens(value.body)
        if (tokens.some((token) => !/^\d+$/.test(token))) {
            issue(["body"], "Corpo: use variáveis numeradas ({{1}}, {{2}}...)")
        } else if (tokens.length > 0) {
            const numbers = variableNumbers(value.body)
            if (numbers.some((number, index) => number !== index + 1)) issue(["body"], "Corpo: numere as variáveis em sequência, a partir de {{1}}")
            if (/^\{\{\s*\d+\s*\}\}/.test(body)) issue(["body"], "Corpo: não pode começar com uma variável")
            else if (/\{\{\s*\d+\s*\}\}$/.test(body)) issue(["body"], "Corpo: não pode terminar com uma variável")
            for (let n = 1; n <= maxVariable(value.body); n++) {
                if (numbers.includes(n) && !value.bodyExamples[n - 1]?.trim()) issue(["bodyExamples", n - 1], `Informe o exemplo de {{${n}}}`)
            }
        }

        // Rodapé
        if (value.footer.length > TEMPLATE_LIMITS.footer) issue(["footer"], `Rodapé: até ${TEMPLATE_LIMITS.footer} caracteres`)
        if (variableTokens(value.footer).length > 0) issue(["footer"], "Rodapé: não aceita variáveis")

        // Botões
        const buttons = value.buttons
        if (buttons.length > TEMPLATE_LIMITS.buttons) issue(["buttons"], `No máximo ${TEMPLATE_LIMITS.buttons} botões`)
        const count = (type: TemplateButtonType) => buttons.filter((button) => button.type === type).length
        if (count("URL") > TEMPLATE_LIMITS.urlButtons) issue(["buttons"], `No máximo ${TEMPLATE_LIMITS.urlButtons} botões de site`)
        if (count("PHONE_NUMBER") > TEMPLATE_LIMITS.phoneButtons) issue(["buttons"], "No máximo 1 botão de telefone")
        if (count("COPY_CODE") > TEMPLATE_LIMITS.copyCodeButtons) issue(["buttons"], "No máximo 1 botão de copiar código")
        const quick = buttons.map((button) => button.type === "QUICK_REPLY")
        const firstQuick = quick.indexOf(true)
        const lastQuick = quick.lastIndexOf(true)
        if (firstQuick !== -1 && quick.slice(firstQuick, lastQuick + 1).includes(false)) {
            issue(["buttons"], "Deixe as respostas rápidas juntas (antes ou depois dos demais botões)")
        }
        buttons.forEach((button, index) => {
            if (button.type !== "COPY_CODE") {
                if (!button.text.trim()) issue(["buttons", index, "text"], "Informe o texto do botão")
                else if (button.text.length > TEMPLATE_LIMITS.buttonText) issue(["buttons", index, "text"], `Até ${TEMPLATE_LIMITS.buttonText} caracteres`)
            }
            if (button.type === "URL") {
                const url = button.url.trim()
                const vars = variableTokens(url)
                if (!/^https?:\/\/[^\s]+\.[^\s]+/.test(url)) issue(["buttons", index, "url"], "Informe um endereço válido (https://...)")
                else if (vars.length > 1 || (vars.length === 1 && (vars[0] !== "1" || !/\{\{\s*1\s*\}\}$/.test(url)))) {
                    issue(["buttons", index, "url"], "Só uma variável, {{1}}, no final do endereço")
                } else if (vars.length === 1 && !/^https?:\/\/\S+$/.test(button.urlExample.trim())) {
                    issue(["buttons", index, "urlExample"], "Informe o endereço completo de exemplo")
                }
            }
            if (button.type === "PHONE_NUMBER" && !/^\+\d{8,15}$/.test(button.phoneNumber.trim())) {
                issue(["buttons", index, "phoneNumber"], "Use o formato internacional: +5541999999999")
            }
            if (button.type === "COPY_CODE") {
                if (!button.example.trim()) issue(["buttons", index, "example"], "Informe o código de exemplo")
                else if (button.example.length > TEMPLATE_LIMITS.copyCode) issue(["buttons", index, "example"], `Até ${TEMPLATE_LIMITS.copyCode} caracteres`)
            }
        })
    })

export type TemplateFormInput = z.input<typeof templateFormSchema>
export type TemplateFormData = z.output<typeof templateFormSchema>
export type TemplateButtonForm = TemplateFormData["buttons"][number]

export const EMPTY_TEMPLATE_FORM: TemplateFormData = {
    name: "",
    category: "MARKETING",
    headerType: "NONE",
    headerText: "",
    headerExample: "",
    headerMedia: null,
    body: "",
    bodyExamples: [],
    footer: "",
    buttons: [],
    authSecurityRecommendation: true,
    authCodeExpirationMinutes: null,
    authButtonText: "Copiar código",
}

/** Normaliza o que o usuário digita no nome (`Boas vindas!` → `boas_vindas`). */
export function normalizeTemplateName(raw: string): string {
    return raw
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase()
        .replace(/[\s-]+/g, "_")
        .replace(/[^a-z0-9_]/g, "")
        .slice(0, TEMPLATE_LIMITS.name)
}

/** Pedido de URL assinada para enviar o exemplo do cabeçalho direto ao storage. */
export const mediaUploadUrlSchema = z
    .object({
        format: z.enum(["IMAGE", "VIDEO", "DOCUMENT"]),
        fileName: z.string().trim().min(1, "Arquivo sem nome").max(200, "Nome do arquivo muito longo"),
        mimeType: z.string().trim().min(1),
        size: z.number().int().positive("Arquivo vazio"),
    })
    .superRefine((value, ctx) => {
        const rule = MEDIA_RULES[value.format]
        if (!rule.mimeTypes.includes(value.mimeType)) ctx.addIssue({ code: "custom", path: ["mimeType"], message: `Tipo de arquivo não aceito: use ${rule.label}` })
        if (value.size > rule.maxBytes) ctx.addIssue({ code: "custom", path: ["size"], message: `Arquivo grande demais: use ${rule.label}` })
    })
export type MediaUploadUrlData = z.output<typeof mediaUploadUrlSchema>

/** Depois do envio ao storage: registra o exemplo na Meta e devolve o `mediaHandle`. */
export const mediaRegisterSchema = z.object({
    format: z.enum(["IMAGE", "VIDEO", "DOCUMENT"]),
    key: z.string().trim().min(1),
    fileName: z.string().trim().min(1).max(200),
})
export type MediaRegisterData = z.output<typeof mediaRegisterSchema>
