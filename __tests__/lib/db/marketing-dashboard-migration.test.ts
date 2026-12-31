import { afterEach, describe, expect, it, vi } from "vitest"
import { MarketingReconciliation } from "@/lib/db/models/MarketingReconciliation"
import { marketingDashboardMigration } from "@/lib/db/migrations/marketing-dashboard"
import { registerMigrations, runMigrations } from "@/lib/db/migrations"

vi.mock("@/lib/db/migrations/registry", () => ({}))
vi.mock("@/lib/logger", () => ({ logger: { error: vi.fn() } }))
const collection = MarketingReconciliation.collection
afterEach(() => { vi.restoreAllMocks() })

describe("Migração da reconciliação de Marketing", () => {
    it("aceita o índice único com outro nome e cria apenas os ausentes", async () => {
        const existing = { name: "outra_chave", key: { companyId: 1, semana: 1 }, unique: true }
        vi.spyOn(collection, "listIndexes").mockReturnValue({ toArray: async () => [existing] } as never)
        const create = vi.spyOn(collection, "createIndex").mockResolvedValue("ok")
        await marketingDashboardMigration.run()
        expect(create).toHaveBeenCalledTimes(2)
        expect(create).not.toHaveBeenCalledWith(existing.key, expect.anything())
    })
    it("propaga a falha de criação do índice único até o boot", async () => {
        vi.spyOn(collection, "listIndexes").mockReturnValue({ toArray: async () => [] } as never)
        const error = new Error("índice indisponível")
        const create = vi.spyOn(collection, "createIndex").mockRejectedValue(error)
        registerMigrations(marketingDashboardMigration)
        await expect(runMigrations()).rejects.toBe(error)
        expect(create).toHaveBeenCalledWith({ companyId: 1, semana: 1 }, { unique: true })
    })
})
