/** Utilitários de chave no storage S3 (sempre prefixadas pela empresa). */

/** Nome de arquivo seguro para compor a chave (sem acentos, espaços ou barras). */
export function safeFileName(name: string): string {
    const clean = name
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[^a-zA-Z0-9._-]+/g, "-")
        .replace(/-+/g, "-")
        .slice(-80)
    return clean || "arquivo"
}

/** Arquivos de uma conversa (enviados pelo atendente e recebidos do cliente). */
export const conversationMediaPrefix = (companyId: string, conversationId: string) => `companies/${companyId}/conversations/${conversationId}/`

/** A chave pertence à conversa da empresa (nunca repassa arquivo de outra empresa/conversa). */
export const isConversationMediaKey = (key: string, companyId: string, conversationId: string) =>
    key.startsWith(conversationMediaPrefix(companyId, conversationId)) && !key.includes("..")

/** Arquivos do cabeçalho de mídia dos templates de campanha da empresa. */
export const campaignHeaderMediaPrefix = (companyId: string) => `companies/${companyId}/campaigns/header-media/`

export const isCampaignHeaderMediaKey = (key: string, companyId: string) => key.startsWith(campaignHeaderMediaPrefix(companyId)) && !key.includes("..")

/** Imagem de um produto da empresa. */
export const productImageKey = (companyId: string, productId: string, extension: string) =>
    `companies/${companyId}/products/${productId}/imagem-${Date.now()}.${extension.replace(/^\./, "")}`

/** Imagem do topo de um modelo de proposta da empresa. */
export const proposalTemplateImageKey = (companyId: string, templateId: string, extension: string) =>
    `companies/${companyId}/proposal-templates/${templateId}/imagem-${Date.now()}.${extension.replace(/^\./, "")}`

/** PDF de uma proposta emitida (imutável: uma chave por versão). */
export const proposalPdfKey = (companyId: string, proposalId: string, fileName: string) => `companies/${companyId}/proposals/${proposalId}/${safeFileName(fileName)}`

/** PDF de cada envio direto da cotação (guardado como foi enviado). */
export const quotePdfKey = (companyId: string, quoteId: string, fileName: string) => `companies/${companyId}/quotes/${quoteId}/${safeFileName(fileName)}`

/** Arquivo de um relatório (PDF, ZC-30; XLSX ou CSV, ZC-89) gerado pelo Agente Assistente ou pelo MCP. */
export const reportFileKey = (companyId: string, reportId: string, fileName: string) => `companies/${companyId}/reports/${reportId}/${safeFileName(fileName)}`

/** Fotos de uma visita (check-in, check-out e campos "Fotos" do formulário; issue #51). */
export const visitPhotoPrefix = (companyId: string, visitId: string) => `companies/${companyId}/visits/${visitId}/`

export const isVisitPhotoKey = (key: string, companyId: string, visitId: string) => key.startsWith(visitPhotoPrefix(companyId, visitId)) && !key.includes("..")

/**
 * Arquivos do Aprender (cursos e aulas). Recurso GLOBAL: a chave não leva empresa
 * (`learning/courses/{cursoId}/...`).
 */
export const learningCoursePrefix = (courseId: string) => `learning/courses/${courseId}/`

export const isLearningCourseKey = (key: string, courseId: string) => key.startsWith(learningCoursePrefix(courseId)) && !key.includes("..")

/** Capa enviada do curso (JPG ou PNG). */
export const learningCourseCoverKey = (courseId: string, extension: string) =>
    `${learningCoursePrefix(courseId)}capa-${Date.now()}.${extension.replace(/^\./, "")}`

/** Vídeo MP4 de uma aula. */
export const learningLessonVideoKey = (courseId: string, lessonId: string, fileName: string) =>
    `${learningCoursePrefix(courseId)}aulas/${lessonId}/video-${Date.now()}-${safeFileName(fileName)}`

/** Quadro tirado do vídeo (JPEG) usado como capa padrão da aula. */
export const learningLessonFrameKey = (courseId: string, lessonId: string) => `${learningCoursePrefix(courseId)}aulas/${lessonId}/quadro-${Date.now()}.jpg`

/** Capa enviada da aula (JPG ou PNG). */
export const learningLessonCoverKey = (courseId: string, lessonId: string, extension: string) =>
    `${learningCoursePrefix(courseId)}aulas/${lessonId}/capa-${Date.now()}.${extension.replace(/^\./, "")}`

/** Foto do perfil do usuário ("Meu perfil", #298). Recurso GLOBAL: a chave não leva empresa (`users/{userId}/...`). */
export const userPhotoPrefix = (userId: string) => `users/${userId}/`

export const isUserPhotoKey = (key: string, userId: string) => key.startsWith(`${userPhotoPrefix(userId)}foto-`) && !key.includes("..")

export const userPhotoKey = (userId: string, extension: string) => `${userPhotoPrefix(userId)}foto-${Date.now()}.${extension.replace(/^\./, "")}`

/** Arquivos de um documento da base de conhecimento do Agente Vendedor (uma pasta por documento, versões dentro). */
export const salesAgentKnowledgeCompanyPrefix = (companyId: string) => `companies/${companyId}/sales-agent/knowledge/`

export const salesAgentKnowledgePrefix = (companyId: string, documentId: string) => `${salesAgentKnowledgeCompanyPrefix(companyId)}${documentId}/`

export const salesAgentKnowledgeKey = (companyId: string, documentId: string, versao: number, fileName: string) => `${salesAgentKnowledgePrefix(companyId, documentId)}${versao}-${safeFileName(fileName)}`

export const isSalesAgentKnowledgeKey = (key: string, companyId: string, documentId: string) => key.startsWith(salesAgentKnowledgePrefix(companyId, documentId)) && !key.includes("..")
