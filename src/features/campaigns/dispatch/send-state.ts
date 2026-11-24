import type { Types } from "mongoose"
import type { ICampaignRecipient } from "@/lib/db/models/CampaignRecipient"

/** Estado inicial do envio do destinatário (motor de disparo). Puro: modelo, motor e migração. */
export const EMPTY_RECIPIENT_SEND = { tentativas: 0, reservadoAte: null, proximaTentativaEm: null, chave: null, seq: 0 } as const

export const recipientKey = (campaignId: Types.ObjectId, recipient: Pick<ICampaignRecipient, "_id" | "envio">) => `campaign:${String(campaignId)}:${String(recipient._id)}:${recipient.envio?.seq ?? 0}`
