/**
 * Nomes dos canais privados do Pusher. Módulo PURO (sem dependências de servidor): pode ser
 * importado por hooks de cliente. A publicação fica em `./channels` (somente servidor).
 */

export const companyAllChannel = (companyId: string) => `private-company-${companyId}-all`
export const companyBranchChannel = (companyId: string, branchId: string) =>
    `private-company-${companyId}-branch-${branchId}`
export const companyConversationChannel = (companyId: string, conversationId: string) =>
    `private-company-${companyId}-conversation-${conversationId}`
/** Configuração de Marketing (páginas e formulários): quem consulta ou configura o Marketing. */
export const companyMarketingChannel = (companyId: string) => `private-company-${companyId}-marketing`
/** Recebimentos de formulários: só quem, além disso, não tem limite de filial nem de carteira. */
export const companyMarketingReceiptsChannel = (companyId: string) => `private-company-${companyId}-marketing-receipts`
export const userChannel = (userId: string) => `private-user-${userId}`
export const integrationChannel = (id: string) => `private-integration-${id}`
/** Canal GLOBAL do painel de cursos do Aprender (administração; sem dado de empresa). */
export const LEARNING_CHANNEL = "private-learning"
export const learningChannel = () => LEARNING_CHANNEL
/** Canal GLOBAL da área dos alunos do Aprender: só avisa que o catálogo mudou (qualquer usuário autenticado). */
export const LEARNING_CATALOG_CHANNEL = "private-learning-catalog"

/** Tema da plataforma (integração "Tema"): qualquer usuário autenticado; payload `{ version }`. */
export const PLATFORM_THEME_CHANNEL = "private-platform-theme"
/** Aparência do Agente Assistente (avatar das respostas): qualquer usuário autenticado; payload vazio. */
export const ASSISTANT_APPEARANCE_CHANNEL = "private-assistant"
