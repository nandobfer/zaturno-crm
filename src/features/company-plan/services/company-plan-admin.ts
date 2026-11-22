import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { Company } from "@/lib/db/models/Company"
import { DomainError } from "@/lib/auth/company-route"

/** Empresa da administração pelo id: id inválido ou inexistente dá 404 (antes de validar o corpo). */
export async function assertCompanyExists(companyId: string): Promise<void> {
    if (!Types.ObjectId.isValid(companyId)) throw new DomainError(404, "Empresa não encontrada")
    await dbConnect()
    if (!(await Company.exists({ _id: companyId }))) throw new DomainError(404, "Empresa não encontrada")
}
