import { FileText } from "lucide-react"
import type { SourceOptions, SourcePick } from "@/components/ui/source-picker"
import { SOURCE_TYPE_LABEL, VARIABLE_FIELDS } from "@/features/campaigns/utils/template-variables"
import { CAMPAIGN_CATALOG } from "@/features/whatsapp/template-mapping/catalogs"

const icons = CAMPAIGN_CATALOG.icons

/**
 * Origens das variáveis do texto do modelo de proposta, no `SourcePicker` (variação reduzida):
 * as mesmas origens das variáveis de template das campanhas que fazem sentido numa proposta
 * (Cliente, Contato, Responsável e Empresa) e o grupo Proposta. O campo escolhido já é a chave da
 * variável (`{{campo}}`), resolvida por `proposalVariables` na prévia e no PDF.
 */
export const PROPOSAL_SOURCE_OPTIONS: SourceOptions = {
    cliente: {
        label: SOURCE_TYPE_LABEL.cliente,
        icon: icons.cliente,
        fields: {
            "cliente.nome": VARIABLE_FIELDS.cliente.razaoSocial,
            "cliente.nomeFantasia": VARIABLE_FIELDS.cliente.nomeFantasia,
            "cliente.documento": "CNPJ/CPF",
            "cliente.cidade": VARIABLE_FIELDS.cliente.cidade,
            "cliente.uf": VARIABLE_FIELDS.cliente.uf,
        },
    },
    contato: {
        label: SOURCE_TYPE_LABEL.contato,
        icon: icons.contato,
        fields: { "contato.nome": VARIABLE_FIELDS.contato.nome, "contato.primeiroNome": VARIABLE_FIELDS.contato.primeiroNome },
    },
    responsavel: {
        label: SOURCE_TYPE_LABEL.responsavel,
        icon: icons.responsavel,
        fields: { "responsavel.vendedor": VARIABLE_FIELDS.responsavel.vendedor, "filial.nome": VARIABLE_FIELDS.responsavel.filial },
    },
    empresa: { label: SOURCE_TYPE_LABEL.empresa, icon: icons.empresa, fields: { "empresa.nome": VARIABLE_FIELDS.empresa.nome } },
    proposta: {
        label: "Proposta",
        icon: FileText,
        fields: {
            "proposta.numero": "Número da proposta",
            itens: "Tabela de itens (linha sozinha)",
            total: "Valor total",
            economia: "Frase da economia com ofertas",
            pagamento: "Condições de pagamento",
            validade: "Data de validade",
            data: "Data de emissão",
            "vendedor.nome": "Quem gera a proposta",
            "vendedor.telefone": "Telefone de quem gera",
            "vendedor.email": "E-mail de quem gera",
        },
    },
}

/** Variável escolhida → texto inserido. A tabela de itens entra sozinha numa linha. */
export function variableToken(pick: SourcePick): string | null {
    if (!pick.campo) return null
    return `{{${pick.campo}}}`
}
