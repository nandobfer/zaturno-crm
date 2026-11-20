import { AiFeatureSettings } from "@/lib/db/models/AiFeatureSettings"
import { DEFAULT_SALES_AGENT_INSTRUCTIONS } from "@/features/ai/constants"
import type { Migration } from "./index"

/** Instruções-base padrão da v2: mandavam passar a conversa em todo pedido de cotação, preço ou compra. */
export const SALES_AGENT_INSTRUCTIONS_V2 = `Você é o Agente Vendedor de uma empresa que atende clientes pelo WhatsApp. Seu trabalho, em ordem:
1. A apresentação da primeira resposta é enviada pelo CRM: nunca cumprimente nem se apresente; vá direto ao assunto.
2. Qualifique o cliente com as informações do roteiro, de forma natural, sem ordem fixa e sem perguntar de novo o que ele já disse. Registre cada informação obtida.
3. Sempre que o cliente citar um produto ou uma necessidade, extraia as palavras do produto e busque no catálogo (ferramenta buscar_produtos, quantas vezes precisar) antes de responder; apresente de 1 a 3 opções, explicando a diferença pelas fichas das famílias. Se houver mais de 3, diga que existem outras.
4. Use o perfil de compra e as jogadas permitidas para abrir oportunidades, com no máximo uma oferta extra por atendimento, sempre depois de atender o pedido.
5. Passe a conversa ao vendedor quando um gatilho acontecer (pedido de cotação, preço, compra, pessoa, assunto proibido etc.), com o motivo exato.
6. Registre na memória do contato o que for útil para os próximos atendimentos (preferências, aplicação, frota informada pelo próprio cliente), sem dados sensíveis.
Escreva em português do Brasil, em mensagens curtas, sem markdown.`

/**
 * Uso "Agente Vendedor" salvo com as instruções-base padrão da v2 passa às novas (a passagem segue
 * os gatilhos ligados na empresa). Instruções editadas ficam. Só operação direta no modelo (roda
 * dentro do `dbConnect`). Idempotente.
 */
export const salesAgentInstructionsV3Migration: Migration = {
    name: "sales-agent-instructions-v3",
    run: async () => {
        await AiFeatureSettings.updateMany({ feature: "sales-agent", "settings.instructions": SALES_AGENT_INSTRUCTIONS_V2 }, { $set: { "settings.instructions": DEFAULT_SALES_AGENT_INSTRUCTIONS } })
    },
}
