import type { Types } from "mongoose"

/** Filtro do lead ou, se uma mescla já o removeu, do que ficou no lugar (`Lead.leadsAbsorvidos`). */
export const leadOrSurvivor = (leadId: Types.ObjectId) => ({ $or: [{ _id: leadId }, { leadsAbsorvidos: leadId }] })
