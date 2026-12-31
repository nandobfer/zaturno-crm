import mongoose, { type ClientSession } from "mongoose"

/**
 * Executa as gravações numa transação (exige replica set, conferido no boot por `scripts/check-mongo-topology.mjs`).
 * Publicação de eventos e auditoria ficam FORA, depois de concluir. Sem conexão aberta, chama direto: a própria gravação
 * acusa a falha (`bufferCommands: false`).
 */
export async function inTransaction<T>(run: (session: ClientSession | undefined) => Promise<T>): Promise<T> {
    if (mongoose.connection.readyState !== 1) return run(undefined)
    return mongoose.connection
        .getClient()
        .withSession((session) => session.withTransaction(() => run(session), { readConcern: { level: "snapshot" }, writeConcern: { w: "majority" }, readPreference: "primary" }))
}
