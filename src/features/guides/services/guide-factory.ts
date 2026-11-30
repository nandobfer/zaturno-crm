import { dbConnect } from "@/lib/db"
import { Guide, GuideVersion } from "@/lib/db/models/Guide"
import { recordAudit } from "@/lib/audit/record"
import { GUIDE_AUDIT_ENTITY } from "../constants"
import { FACTORY_GUIDES, type FactoryGuide } from "../factory-content"
import { loggerFor } from "@/lib/logger"

/**
 * Semeadura idempotente dos guias de fábrica (ZC-24), feita na primeira leitura de cada processo (Vercel, `qa` e
 * Docker, sem passo manual). Só cria quando nunca existiu guia com aquela `fabrica` (arquivado ou alterado pelo dono
 * nunca é recriado) e quando a rota ainda não tem guia do dono. Corrida entre requisições: os índices únicos de
 * `fabrica` e de `rota` resolvem, e o erro de chave duplicada é ignorado.
 */

const guideLog = () => loggerFor({ module: "guides" })
const SYSTEM_ACTOR = "sistema"
let seeded: Promise<void> | null = null
/** Última falha da semeadura, mostrada no card da integração (o dono acompanha ali, não só no log). */
let lastFailure: string | null = null

export const FACTORY_SEED_FAILURE =
    "Não consegui publicar os guias de fábrica (Dashboard, Cadastro da empresa e Clientes) neste ambiente. Confira a conexão com o banco; nova tentativa na próxima abertura desta tela."

const isDuplicateKey = (error: unknown) => (error as { code?: unknown } | null)?.code === 11000

async function seedOne(factory: FactoryGuide): Promise<void> {
    if (await Guide.exists({ fabrica: factory.chave })) return
    if (await Guide.exists({ rota: factory.rota, arquivado: false })) return
    try {
        const guide = await Guide.create({ rota: factory.rota, fabrica: factory.chave, ativo: true, versaoAtiva: 1, ultimaVersao: 1, criadoPor: SYSTEM_ACTOR })
        await GuideVersion.create({ guideId: guide._id, versao: 1, conteudo: factory.conteudo, notas: "Guia de fábrica (ZC-24)", reexibir: false, publicadoPor: SYSTEM_ACTOR, publicadoEm: new Date() })
        await recordAudit({ userId: SYSTEM_ACTOR, entidade: GUIDE_AUDIT_ENTITY, entidadeId: String(guide._id), acao: "PUBLICAR", antes: {}, depois: { rota: factory.rota, versao: 1, fabrica: factory.chave } })
        guideLog().info({ guideId: String(guide._id), rota: factory.rota }, "[guides] Guia de fábrica publicado")
    } catch (error) {
        if (!isDuplicateKey(error)) throw error
    }
}

/** Semeia (uma vez por processo) e devolve o aviso da última falha, ou `null`. Nunca lança. */
export async function ensureFactoryGuides(): Promise<string | null> {
    seeded ??= (async () => {
        await dbConnect()
        for (const factory of FACTORY_GUIDES) await seedOne(factory)
        lastFailure = null
    })().catch((error: unknown) => {
        seeded = null
        lastFailure = FACTORY_SEED_FAILURE
        guideLog().warn({ err: error }, "[guides] Falha ao semear os guias de fábrica; nova tentativa na próxima leitura")
    })
    await seeded
    return lastFailure
}

/** Só para testes: esquece a semeadura deste processo. */
export function resetFactorySeedForTests(): void {
    seeded = null
    lastFailure = null
}
