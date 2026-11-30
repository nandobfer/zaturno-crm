import type { Migration } from "./index"

/**
 * Índices das coleções de IA que vêm com o módulo `/ia` da biblioteca (ZC-75): `ai_consumption_logs` (o `dedupKey`
 * único impede contar duas vezes a mesma medição, mais os de consulta da aba Consumo), `ai_model_favorites` (um por
 * usuário, provedor e modelo) e `ai_custom_providers` (`slug` único). Criados explicitamente: o autoIndex do Mongoose não
 * roda para modelos compilados antes da conexão. Idempotente.
 */
export const aiLibIndexesMigration: Migration = {
    name: "ai-lib-indexes",
    run: async () => {
        const { iaModels } = await import("@nandobfer/integracoes/modules/integrations/ia/models/index")
        const models = iaModels()
        await models.AiConsumption.createIndexes()
        await models.AiModelFavorite.createIndexes()
        await models.AiCustomProvider.createIndexes()
    },
}
