import type { TemplateFormData } from "../../../schemas/whatsapp-template.schema"
import type { WhatsAppTemplateDto } from "../../../types"
import { examplesArray } from "../../../utils/template-variables"

/** Conversões puras do template da Meta para o formulário de edição (tela). */

let buttonSeq = 0
export const newButtonId = () => `btn-${Date.now().toString(36)}-${(buttonSeq++).toString(36)}`

/** Validade do código no rodapé fixo da Meta ("Este código expira em 10 minutos."). */
function expirationMinutes(footer: string | null): number | null {
    const match = footer ? /(\d+)\s*minuto/i.exec(footer) : null
    return match ? Number(match[1]) : null
}

/**
 * Template → valores iniciais do formulário. Cabeçalho de mídia volta sem `mediaHandle`: a Meta
 * exige um arquivo novo ao alterar o conteúdo (a prévia usa o exemplo guardado pela Meta).
 * Autenticação: corpo e rodapé têm texto fixo da Meta; só a recomendação de segurança, a validade e
 * o texto do botão voltam para o formulário.
 */
export function templateToForm(template: WhatsAppTemplateDto): TemplateFormData {
    const header = template.header
    const otp = template.buttons.find((button) => button.type === "OTP")
    return {
        name: template.name,
        category: template.category,
        headerType: header ? header.format : "NONE",
        headerText: header?.format === "TEXT" ? header.text : "",
        headerExample: header?.format === "TEXT" ? (header.examples?.["1"] ?? "") : "",
        headerMedia: header && header.format !== "TEXT" ? { mediaHandle: "", fileName: "", mimeType: "", previewUrl: header.exampleUrl ?? null } : null,
        body: template.category === "AUTHENTICATION" ? "" : template.body.text,
        bodyExamples: template.category === "AUTHENTICATION" ? [] : examplesArray(template.body.examples),
        footer: template.category === "AUTHENTICATION" ? "" : (template.footer ?? ""),
        buttons: template.buttons.flatMap((button) =>
            button.type === "OTP"
                ? []
                : [
                      {
                          id: newButtonId(),
                          type: button.type,
                          text: "text" in button ? button.text : "",
                          url: button.type === "URL" ? button.url : "",
                          urlExample: button.type === "URL" ? (button.example ?? "") : "",
                          phoneNumber: button.type === "PHONE_NUMBER" ? button.phoneNumber : "",
                          example: button.type === "COPY_CODE" ? button.example : "",
                      },
                  ],
        ),
        authSecurityRecommendation: template.category === "AUTHENTICATION" ? /seguran/i.test(template.body.text) : true,
        authCodeExpirationMinutes: template.category === "AUTHENTICATION" ? expirationMinutes(template.footer) : null,
        authButtonText: otp?.text ?? "Copiar código",
    }
}

/** Texto fixo da Meta nos templates de autenticação (para a prévia). */
export function authenticationPreview(values: { authSecurityRecommendation?: boolean; authCodeExpirationMinutes?: number | null }) {
    const body = `*123456* é o seu código de verificação.${values.authSecurityRecommendation ?? true ? " Para sua segurança, não o compartilhe." : ""}`
    const footer = values.authCodeExpirationMinutes ? `Este código expira em ${values.authCodeExpirationMinutes} minutos.` : ""
    return { body, footer }
}
