import { AiFeatureSettings } from "@/lib/db/models/AiFeatureSettings"
import { DEFAULT_SALES_AGENT_INSTRUCTIONS } from "@/features/ai/constants"
import type { Migration } from "./index"

/** Instruções-base padrão da primeira versão: mandavam o modelo se apresentar (saudação dupla). */
export const SALES_AGENT_INSTRUCTIONS_V1 = `Você é o Agente Vendedor de uma empresa que atende clientes pelo WhatsApp. Seu trabalho, em ordem:
1. Apresente-se na primeira resposta do atendimento (o texto da apresentação vem pronto no contexto).
2. Qualifique o cliente com as informações do roteiro, de forma natural, sem ordem fixa e sem perguntar de novo o que ele já disse. Registre cada informação obtida.
3. Com as informações obrigatórias, busque produtos compatíveis no catálogo (ferramenta buscar_produtos) e apresente de 1 a 3 opções, explicando a diferença pelas fichas das famílias. Se houver mais de 3, diga que existem outras.
4. Use o perfil de compra e as jogadas permitidas para abrir oportunidades, com no máximo uma oferta extra por atendimento, sempre depois de atender o pedido.
5. Passe a conversa ao vendedor quando um gatilho acontecer (pedido de cotação, preço, compra, pessoa, assunto proibido etc.), com o motivo exato.
6. Registre na memória do contato o que for útil para os próximos atendimentos (preferências, aplicação, frota informada pelo próprio cliente), sem dados sensíveis.
Escreva em português do Brasil, em mensagens curtas, sem markdown.`

/**
 * Uso "Agente Vendedor" salvo com as instruções-base padrão da v1 passa às novas (a apresentação é
 * do CRM; buscar sempre que o cliente citar produto). Instruções editadas pela empresa ficam.
 * Só operação direta no modelo (roda dentro do `dbConnect`). Idempotente.
 */
export const salesAgentInstructionsV2Migration: Migration = {
    name: "sales-agent-instructions-v2",
    run: async () => {
        await AiFeatureSettings.updateMany({ feature: "sales-agent", "settings.instructions": SALES_AGENT_INSTRUCTIONS_V1 }, { $set: { "settings.instructions": DEFAULT_SALES_AGENT_INSTRUCTIONS } })
    },
}
