import { CustomField } from "@/lib/db/models/CustomField"
import { logger } from "@/lib/logger"
import { CONNECTORS } from "@/features/data-sources/constants"
import type { Migration } from "./index"

/**
 * Casas decimais dos campos Número (GO-DEV-764): os campos ligados a colunas inteiras da fonte
 * passam a inteiro; os demais campos Número que já
 * existiam continuam decimais (até 2 casas). Só toca campo sem a opção gravada: idempotente, e a
 * escolha feita depois pela empresa nunca é sobrescrita.
 */

const MARKER = "custom-field-decimals"

/** Colunas de conector que alimentam campos inteiros. */
export const INTEGER_SOURCE_COLUMNS = Object.values(CONNECTORS).flatMap((connector) => connector.colunasCampos.filter((column) => column.tipo === "numero" && column.casasDecimais === "inteiro").map((column) => column.coluna))

export async function backfillCustomFieldDecimals(): Promise<{ inteiros: number; decimais: number }> {
    const pending = { tipo: "numero" as const, casasDecimais: null }
    const inteiros = await CustomField.updateMany({ ...pending, preenchidoPor: "fonte", colunaFonte: { $in: INTEGER_SOURCE_COLUMNS } }, { $set: { casasDecimais: "inteiro" } })
    const decimais = await CustomField.updateMany(pending, { $set: { casasDecimais: "decimal" } })
    const result = { inteiros: inteiros.modifiedCount, decimais: decimais.modifiedCount }
    if (result.inteiros || result.decimais) logger.info(result, "[migration] Casas decimais dos campos Número preenchidas")
    return result
}

export const customFieldDecimalsMigration: Migration = {
    name: MARKER,
    async run() {
        try {
            await backfillCustomFieldDecimals()
        } catch (err) {
            // Campo sem a opção é lido como decimal: a tela e a validação funcionam até a próxima tentativa.
            logger.error({ err }, "[migration] Falha ao preencher as casas decimais dos campos Número")
        }
    },
}
