import mongoose, { Schema, type InferSchemaType, type Model, type Types } from "mongoose"
import { auditPlugin } from "../plugins/audit.plugin"
import { purchaseProfileSchema, purchaseWindowSchema } from "./purchase-window"
import { HEX_COLOR_REGEX, SLUG_REGEX } from "@/lib/companies/validation"
import { COMPANY_DESCRIPTION_MAX, COMPANY_MENUS, DEFAULT_COMPANY_ICON } from "@/lib/companies/identity"
import { isCompanyIconId } from "@/lib/companies/icon-catalog"

/**
 * Empresa (coleção GLOBAL `companies`). Cada empresa é um CRM, resolvido pelo `slug` da URL.
 * Identidade visual (logo, cores) vem daqui — nunca hardcoded.
 */

export { SLUG_REGEX, HEX_COLOR_REGEX }

const companySchema = new Schema(
    {
        slug: {
            type: String,
            required: [true, "Identificador (slug) é obrigatório"],
            unique: true,
            trim: true,
            lowercase: true,
            match: [SLUG_REGEX, "Identificador inválido: use 3 a 40 letras minúsculas, números e hífen"],
        },
        nome: {
            type: String,
            required: [true, "Nome é obrigatório"],
            trim: true,
            minlength: [2, "Nome deve ter ao menos 2 caracteres"],
            maxlength: [120, "Nome não pode exceder 120 caracteres"],
        },
        ativa: { type: Boolean, default: true },
        logo: {
            type: new Schema(
                {
                    key: { type: String, required: true },
                    contentType: { type: String, required: true },
                    atualizadoEm: { type: Date, required: true },
                },
                { _id: false },
            ),
            default: null,
        },
        /** Identidade do CRM (#189): descrição sob o nome, ícone (sem logo) e fundo do menu no tema Padrão. */
        descricao: { type: String, trim: true, maxlength: [COMPANY_DESCRIPTION_MAX, `Descrição não pode exceder ${COMPANY_DESCRIPTION_MAX} caracteres`], default: "" },
        /** ZC-22: qualquer ícone do lucide ou um apelido antigo (`isCompanyIconId`); sem enum, a lista tem mais de 2 mil nomes. */
        icone: { type: String, validate: { validator: isCompanyIconId, message: "Ícone inválido" }, default: DEFAULT_COMPANY_ICON },
        menu: { type: String, enum: COMPANY_MENUS, default: "marca" },
        /** Capa do cartão do hub (S3) e o ponto do enquadramento 3:1 (`object-position` em %). */
        capa: {
            type: new Schema(
                {
                    key: { type: String, required: true },
                    contentType: { type: String, required: true },
                    atualizadoEm: { type: Date, required: true },
                    focoX: { type: Number, min: 0, max: 100, default: 50 },
                    focoY: { type: Number, min: 0, max: 100, default: 50 },
                },
                { _id: false },
            ),
            default: null,
        },
        cores: {
            primaria: {
                type: String,
                required: [true, "Cor primária é obrigatória"],
                match: [HEX_COLOR_REGEX, "Cor inválida: use o formato #RRGGBB"],
                default: "#0B57C4",
            },
            secundaria: {
                type: String,
                match: [HEX_COLOR_REGEX, "Cor inválida: use o formato #RRGGBB"],
                default: null,
            },
        },
        /** Situação de compra dos clientes (filial sem regra própria usa esta); `null` = padrão 6/12 meses. */
        situacaoCompra: { type: purchaseWindowSchema, default: null },
        /** Tags de perfil de compra (Compra frequente, Esfriando, Novo cliente); `null` = padrão. */
        perfilCompra: { type: purchaseProfileSchema, default: null },
        /**
         * Plano da empresa (ZC-12): `escolhidoId: null` segue o plano padrão; `desde` é a entrada no plano atual (início do
         * ciclo); `descontinuado` guarda o retrato do plano desativado/excluído, que vale até `ate`. Empresa sem o campo
         * (anterior à ZC-12) segue o padrão. Gravado só por `company-plan-service`.
         */
        plano: {
            type: new Schema(
                {
                    escolhidoId: { type: String, default: null },
                    cobranca: { type: String, enum: ["mensal", "anual"], default: "mensal" },
                    vigenteId: { type: String, default: null },
                    desde: { type: Date, required: true },
                    descontinuado: {
                        type: new Schema({ plano: { type: Schema.Types.Mixed, required: true }, ate: { type: Date, required: true } }, { _id: false }),
                        default: null,
                    },
                },
                { _id: false },
            ),
            default: null,
        },
        /**
         * Dados de cobrança (ZC-23): pedidos na primeira compra e editáveis no Meu plano. A empresa é a cliente
         * pagante (um cliente do gateway por modo, guardado em `clientes[gateway][modo]`). O nome não é `cobranca` para
         * não confundir com `plano.cobranca` (mensal/anual).
         */
        dadosCobranca: {
            type: new Schema(
                {
                    razaoSocial: { type: String, required: true, trim: true },
                    cnpj: { type: String, required: true },
                    email: { type: String, required: true, trim: true, lowercase: true },
                    celular: { type: String, required: true },
                    clientes: { type: Schema.Types.Mixed, default: {} },
                    atualizadoEm: { type: Date, required: true },
                    atualizadoPor: { type: String, required: true },
                },
                { _id: false, minimize: false },
            ),
            default: null,
        },
        /**
         * Sobreposição da administração (ZC-23, D17): a troca manual do plano vale sobre a assinatura (nas renovações e
         * depois do fim dela) até "Seguir assinatura". Fica fora de `plano` porque as correções automáticas regravam o
         * subdocumento inteiro. Ausente = `false`.
         */
        planoSobreposto: { type: Boolean, default: false },
        /** Usuário que criou a empresa no autocadastro (ZC-23, D24); `null` quando criada pela administração. */
        criadaPor: { type: String, default: null },
        /** Quando os perfis da empresa nasceram (ZC-26: clones dos globais abaixo do perfil do dono); `null` = ainda não. */
        perfisIniciadosEm: { type: Date, default: null },
        /** Trava com prazo do nascimento dos perfis (ZC-26): vencida, outra chamada assume. `null` = livre. */
        perfisIniciandoEm: { type: Date, default: null },
        /** Globais cujo clone a empresa excluiu (ZC-26): a sincronização nunca os recria. */
        perfisIgnorados: { type: [Schema.Types.ObjectId], default: [] },
    },
    { collection: "companies" },
)

companySchema.plugin(auditPlugin)
companySchema.index({ ativa: 1, nome: 1 })
companySchema.index({ "plano.vigenteId": 1 })

export type ICompany = InferSchemaType<typeof companySchema> & { _id: Types.ObjectId }

export const Company: Model<ICompany> =
    (mongoose.models.Company as Model<ICompany>) || mongoose.model<ICompany>("Company", companySchema)
