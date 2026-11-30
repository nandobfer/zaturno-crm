import { Schema, model, models, type Document, type Model } from "mongoose"
import { auditPlugin } from "../plugins/audit.plugin"
import type { EncryptedSecret } from "@/lib/crypto/secretBox"
import type { PublicFieldValue } from "@/lib/integrations/catalog"

/**
 * Configuração persistida de uma integração. Um documento por `integrationId`, no mesmo formato da central
 * `@nandobfer/integracoes` (que reaproveita este model pelo nome quando ele já está registrado).
 *
 * - `publicValues`: texto/número/booleano simples, visível e editável na tela.
 * - `secretValues`: segredos criptografados (AES-256-GCM, ver `secretBox`). `null` significa
 *   "limpo explicitamente pelo administrador" — distinto de chave ausente, que cai no `.env`.
 */
export interface IIntegration extends Document {
    integrationId: string
    /** Legado (antes da ZC-71): gravado por compatibilidade, não é mais lido (debug sempre ativo). */
    environment: "interno" | "externo"
    debugMode: boolean
    /** URL da documentação Swagger (OpenAPI 3.x). Opcional; fora dos campos públicos. */
    swaggerUrl?: string | null
    publicValues: Record<string, PublicFieldValue>
    secretValues: Record<string, EncryptedSecret | null>
    /** Chaveiro dos provedores de IA por API key (campos `keyRing`): chaves nomeadas, várias em uso. */
    apiKeys?: { id: string; name: string; secret: EncryptedSecret; createdAt: Date; updatedAt: Date; createdBy?: string; billing?: unknown }[]
    /** Ids das chaves em uso (rodízio). */
    selectedApiKeyIds?: string[]
    /**
     * Chave principal do chaveiro (módulo `/ia`, ZC-75): sempre em uso; o teste do provedor e a "Todas" das assinaturas
     * usam ela. Sem principal o provedor fica "não configurado" (a migração `ai-key-ring-principal` define a de antes).
     */
    activeApiKeyId?: string | null
    createdBy: string
    createdAt: Date
    updatedBy: string
    updatedAt: Date
}

const IntegrationSchema = new Schema(
    {
        integrationId: { type: String, required: true, unique: true, index: true },
        environment: { type: String, enum: ["interno", "externo"], required: true },
        debugMode: { type: Boolean, default: false },
        swaggerUrl: { type: String, default: null },
        publicValues: { type: Schema.Types.Mixed, default: {} },
        secretValues: { type: Schema.Types.Mixed, default: {} },
        apiKeys: { type: [Schema.Types.Mixed], default: undefined },
        selectedApiKeyIds: { type: [String], default: undefined },
        activeApiKeyId: { type: String, default: undefined },
    },
    { collection: "integration_configs", minimize: false },
)

IntegrationSchema.plugin(auditPlugin)

if (process.env.NODE_ENV === "development") {
    delete models.Integration
}

export const Integration: Model<IIntegration> =
    (models.Integration as Model<IIntegration>) || model<IIntegration>("Integration", IntegrationSchema)

export default Integration
