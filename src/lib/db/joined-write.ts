import type { ClientSession, Types } from "mongoose"
import { inTransaction } from "./transaction"

/**
 * Gravação ou conferência que só vale junto com outra, na mesma transação: se lançar, nenhuma das duas fica. Quando a
 * outra vincula um contato a um cliente, recebe o contato, para quem precisa retomar o que vem depois do vínculo.
 */
export type JoinedWrite = (session: ClientSession | undefined, contatoVinculado?: Types.ObjectId) => Promise<void>

/** Opções da gravação: nenhuma quando ela é feita sozinha. */
type WriteOptions = [] | [{ session: ClientSession | undefined }]

/** Executa a gravação sozinha ou, com `juntoCom`, as duas na mesma transação (que pode ser refeita pelo banco). */
export async function writeWith(juntoCom: JoinedWrite | undefined, write: (...options: WriteOptions) => Promise<unknown>): Promise<void> {
    if (!juntoCom) return void (await write())
    await inTransaction(async (session) => {
        await write({ session })
        await juntoCom(session)
    })
}
