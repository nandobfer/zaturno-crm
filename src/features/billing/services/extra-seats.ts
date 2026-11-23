import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { BillingSubscription } from "@/lib/db/models/BillingSubscription"

/**
 * Vagas adicionais ativas da empresa (ZC-23): soma dos blocos pagos ainda dentro do acesso — ativos, em
 * retentativa (a falha de cobrança não corta) e cancelados até o fim do período pago (`acessoAte`). O cancelamento
 * agendado ainda não enviado continua `ativa`. Checkout não pago não vira bloco, então nunca conta.
 */
export async function activeExtraSeats(companyId: string, now = new Date()): Promise<number> {
    if (!Types.ObjectId.isValid(companyId)) return 0
    await dbConnect()
    const [row] = await BillingSubscription.aggregate<{ total: number }>([
        {
            $match: {
                companyId: new Types.ObjectId(companyId),
                tipo: "vagas",
                $or: [{ estado: { $in: ["ativa", "em_retentativa"] } }, { estado: "cancelada", acessoAte: { $gt: now } }],
            },
        },
        { $group: { _id: null, total: { $sum: "$quantidade" } } },
    ])
    return row?.total ?? 0
}
