import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { DomainError } from "@/lib/auth/company-route"
import { Company } from "@/lib/db/models/Company"
import { User } from "@/lib/db/models/User"
import { assistantMemoryScopeSchema } from "../schemas"
import type { AssistantMemoryScope } from "./memory"

/** Escopo das memórias pedido pela aba do administrador (`?escopo=&companyId=&userId=`), conferido no banco. */
export async function memoryScopeOf(searchParams: URLSearchParams): Promise<AssistantMemoryScope> {
    const parsed = assistantMemoryScopeSchema.safeParse(Object.fromEntries(searchParams.entries()))
    if (!parsed.success) throw new DomainError(400, "Escolha o escopo das memórias", "INVALID_INPUT")
    const scope = parsed.data
    await dbConnect()
    if (scope.escopo === "empresa" && !(await Company.exists({ _id: new Types.ObjectId(scope.companyId) }))) throw new DomainError(404, "Empresa não encontrada", "NOT_FOUND")
    if (scope.escopo === "usuario" && !(await User.exists({ _id: new Types.ObjectId(scope.userId) }))) throw new DomainError(404, "Pessoa não encontrada", "NOT_FOUND")
    return scope.escopo === "empresa" ? { escopo: "empresa", companyId: scope.companyId.toLowerCase() } : scope.escopo === "usuario" ? { escopo: "usuario", userId: scope.userId.toLowerCase() } : { escopo: "global" }
}
