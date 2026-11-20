import type { MessageContent } from "@/lib/db/models/Message"
import type { SendMessageInput } from "../schemas"
import type { MessageDto } from "../types"

/**
 * Conteúdo do balão otimista (antes da resposta do servidor), no mesmo formato gravado pelo
 * `send-service`, e o caminho de volta (reenvio de um balão otimista que falhou).
 */

export function optimisticContent(input: SendMessageInput): Pick<MessageDto, "tipo" | "conteudo"> {
    switch (input.tipo) {
        case "template":
            // O balão otimista de template recebe o conteúdo renderizado por `useSendTemplate`.
            return { tipo: "template", conteudo: { templateId: input.templateId, templateName: input.templateName, texto: `Template ${input.templateName}` } }
        case "interactive_buttons":
            return { tipo: "interactive_buttons", conteudo: { texto: input.texto, botoes: input.botoes, cabecalho: input.cabecalho, rodape: input.rodape } }
        case "media":
            return {
                tipo: input.mediaType === "sticker" ? "sticker" : "media",
                conteudo: {
                    midia: {
                        mediaType: input.mediaType,
                        mimeType: input.mimeType,
                        fileName: input.fileName,
                        fileSize: input.fileSize,
                        storageKey: input.storageKey,
                        status: "disponivel",
                        caption: input.legenda,
                        voz: input.voz,
                        duracaoSegundos: input.duracaoSegundos,
                    },
                },
            }
        case "location":
            return { tipo: "location", conteudo: { localizacao: { latitude: input.latitude, longitude: input.longitude, name: input.nome, address: input.endereco } } }
        case "contacts":
            return {
                tipo: "contacts",
                conteudo: { contatos: input.contatos.map((contact) => ({ nome: contact.nome, telefones: contact.telefones.map((phone) => ({ phone: phone.phone })), emails: contact.emails, empresa: contact.empresa, cargo: contact.cargo })) },
            }
        case "interactive_list":
            return {
                tipo: "interactive_list",
                conteudo: {
                    texto: input.texto,
                    cabecalho: input.cabecalho,
                    rodape: input.rodape,
                    lista: { buttonText: input.botaoLista, sections: input.secoes.map((section) => ({ title: section.titulo, rows: section.opcoes.map((row) => ({ id: row.id, title: row.titulo, description: row.descricao })) })) },
                },
            }
        case "interactive_cta_url":
            return { tipo: "interactive_cta_url", conteudo: { texto: input.texto, cabecalho: input.cabecalho, rodape: input.rodape, link: { buttonText: input.botaoTexto, url: input.url } } }
        case "location_request":
            return { tipo: "location_request", conteudo: { texto: input.texto } }
        default:
            return { tipo: "text", conteudo: { texto: input.texto } }
    }
}

/**
 * Reconstrói o pedido de envio a partir de um balão otimista que falhou (reenvio local). Anexo
 * que nem chegou ao storage não tem `storageKey`: é reenviado pelo fluxo de anexos.
 */
export function inputFromMessage(message: Pick<MessageDto, "tipo" | "conteudo">, responderA?: string): SendMessageInput | null {
    const content: MessageContent = message.conteudo
    const reply = responderA ? { responderA } : {}
    switch (message.tipo) {
        case "text":
            return content.texto ? { tipo: "text", texto: content.texto, ...reply } : null
        case "interactive_buttons":
            return content.texto && content.botoes?.length ? { tipo: "interactive_buttons", texto: content.texto, botoes: content.botoes, cabecalho: content.cabecalho, rodape: content.rodape, ...reply } : null
        case "template":
            return content.templateName && content.templateId
                ? {
                      tipo: "template",
                      templateId: content.templateId,
                      templateName: content.templateName,
                      language: content.language ?? "pt_BR",
                      parametros: Object.fromEntries((content.parametros ?? []).map((value, index) => [String(index + 1), value])),
                      ...(content.parametrosCabecalho ? { parametrosCabecalho: content.parametrosCabecalho } : {}),
                      ...(content.parametrosBotoes ? { parametrosBotoes: content.parametrosBotoes } : {}),
                      ...(content.midia?.storageKey && content.midia.mimeType && content.midia.fileName && content.midia.fileSize
                          ? { midiaCabecalho: { storageKey: content.midia.storageKey, mimeType: content.midia.mimeType, fileName: content.midia.fileName, fileSize: content.midia.fileSize } }
                          : {}),
                      ...reply,
                  }
                : null
        case "media":
        case "sticker": {
            const media = content.midia
            if (!media?.storageKey || !media.mimeType || !media.fileName || !media.fileSize) return null
            return {
                tipo: "media",
                storageKey: media.storageKey,
                mediaType: media.mediaType as "image",
                mimeType: media.mimeType,
                fileName: media.fileName,
                fileSize: media.fileSize,
                legenda: media.caption,
                voz: media.voz,
                duracaoSegundos: media.duracaoSegundos,
                ...reply,
            }
        }
        case "location":
            return content.localizacao
                ? { tipo: "location", latitude: content.localizacao.latitude, longitude: content.localizacao.longitude, nome: content.localizacao.name, endereco: content.localizacao.address, ...reply }
                : null
        case "contacts":
            return content.contatos?.length
                ? {
                      tipo: "contacts",
                      contatos: content.contatos.map((contact) => ({ nome: contact.nome, telefones: contact.telefones.map((phone) => ({ phone: phone.phone ?? "" })), emails: contact.emails, empresa: contact.empresa, cargo: contact.cargo })),
                      ...reply,
                  }
                : null
        case "interactive_list":
            return content.texto && content.lista
                ? {
                      tipo: "interactive_list",
                      texto: content.texto,
                      botaoLista: content.lista.buttonText,
                      secoes: content.lista.sections.map((section) => ({ titulo: section.title, opcoes: section.rows.map((row) => ({ id: row.id, titulo: row.title, descricao: row.description })) })),
                      cabecalho: content.cabecalho,
                      rodape: content.rodape,
                      ...reply,
                  }
                : null
        case "interactive_cta_url":
            return content.texto && content.link ? { tipo: "interactive_cta_url", texto: content.texto, botaoTexto: content.link.buttonText, url: content.link.url, cabecalho: content.cabecalho, rodape: content.rodape, ...reply } : null
        case "location_request":
            return content.texto ? { tipo: "location_request", texto: content.texto, ...reply } : null
        default:
            return null
    }
}
