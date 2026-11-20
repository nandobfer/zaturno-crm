import { serializeAssignment, type AssignmentStore } from "@nandobfer/perfix"
import { dbConnect } from "@/lib/db"
import { User } from "@/lib/db/models/User"
import { parseCrmAssignment, type CrmAssignmentExtra } from "./assignment"

/** Atribuições (cargos + vínculos empresa/filial) no perfil do usuário (`users.atribuicao`), pela conta (`authId`). */
export function createMongoAssignmentStore(): AssignmentStore<CrmAssignmentExtra> {
    return {
        async get(authId) {
            await dbConnect()
            const profile = await User.findOne({ authId }).select("atribuicao").lean()
            return parseCrmAssignment(profile?.atribuicao)
        },
        async set(authId, assignment) {
            await dbConnect()
            await User.updateOne({ authId }, { $set: { atribuicao: serializeAssignment(assignment) } })
        },
        async list(predicate) {
            await dbConnect()
            const rows = await User.find({}).select("authId atribuicao").lean()
            return rows
                .map((row) => ({ userId: row.authId, assignment: parseCrmAssignment(row.atribuicao) }))
                .filter((row) => !predicate || predicate(row.assignment))
        },
    }
}
