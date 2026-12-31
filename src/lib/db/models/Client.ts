import mongoose, { Schema, type InferSchemaType, type Model, type Types } from "mongoose"
import { personIdOrNull } from "@/lib/db/person-id"
import { CLIENT_BOLSAO_MOTIVOS } from "@/features/clients/utils/client-bolsao"
import { PORTFOLIO_EVENTS } from "@/features/clients/utils/client-portfolio-history"
import { IMPORTANCE_LEVELS } from "@/features/client-importance/constants"
import { auditPlugin } from "../plugins/audit.plugin"

/**
 * Cliente (empresa compradora) — `clients`, dado de negócio da empresa.
 * Documento (CNPJ/CPF) só com dígitos, único POR EMPRESA. Opt-out nunca é desfeito por importação.
 */
const optOutSchema = new Schema(
    {
        em: { type: Date, required: true },
        motivo: { type: String, enum: ["descadastro", "consentimento", "manual"], required: true },
        origemMensagemId: { type: Schema.Types.ObjectId, default: null },
    },
    { _id: false },
)

/**
 * Origem do cliente na fonte de dados da empresa: `codigo` do cliente na fonte e a última
 * sincronização. O vendedor nunca vem da fonte: o dono é definido só no CRM (issue #86).
 */
const clientExternalSchema = new Schema(
    {
        fonteId: { type: Schema.Types.ObjectId, ref: "DataSource", required: true },
        codigo: { type: String, required: true },
        sincronizadoEm: { type: Date, required: true },
    },
    { _id: false },
)

/** Endereço do cadastro na fonte (entrega, senão cobrança); o número vem dentro do logradouro. */
const clientAddressSchema = new Schema(
    {
        logradouro: { type: String, default: "" },
        complemento: { type: String, default: "" },
        bairro: { type: String, default: "" },
        cep: { type: String, default: "" },
    },
    { _id: false },
)

/** Uma troca manual de filial (com o motivo): histórico permanente, fora da `audit_logs` (que é capped). */
const branchChangeSchema = new Schema(
    {
        de: { type: Schema.Types.ObjectId, ref: "Branch", default: null },
        para: { type: Schema.Types.ObjectId, ref: "Branch", required: true },
        em: { type: Date, required: true },
        porId: { type: Schema.Types.ObjectId, ref: "User", required: true },
        motivo: { type: String, required: true, trim: true },
    },
    { _id: false },
)

/** Uma troca do vendedor dono (issue #86): histórico permanente da carteira, fora da `audit_logs`. */
const portfolioChangeSchema = new Schema(
    {
        de: { type: Schema.Types.ObjectId, ref: "User", default: null },
        para: { type: Schema.Types.ObjectId, ref: "User", default: null },
        em: { type: Date, required: true },
        evento: { type: String, enum: [...PORTFOLIO_EVENTS], required: true },
        porId: { type: Schema.Types.ObjectId, ref: "User", default: null, set: personIdOrNull },
        /** "Voltou ao Bolsão por {X} dias sem contato" (issue #88): os dias da regra no momento. */
        dias: { type: Number, default: null },
    },
    { _id: false },
)

/** Aviso "volta ao Bolsão em {Y} dias" já dado (issue #88): não se repete até um contato ou troca de dono. */
const portfolioWarningSchema = new Schema(
    {
        em: { type: Date, required: true },
        dias: { type: Number, required: true },
    },
    { _id: false },
)

/**
 * Bolsão de clientes (issue #50): presente só enquanto o cliente está sem dono — desde quando, o motivo
 * e o dono anterior (`clients/utils/client-bolsao.ts`). Limpo (`null`) quando o cliente ganha um vendedor.
 */
const clientBolsaoSchema = new Schema(
    {
        desde: { type: Date, required: true },
        motivo: { type: String, enum: [...CLIENT_BOLSAO_MOTIVOS], required: true },
        deUserId: { type: Schema.Types.ObjectId, ref: "User", default: null },
        /** "Voltou de {nome} sem venda em {N} dias" (issue #245): os dias do prazo. */
        dias: { type: Number, default: null },
    },
    { _id: false },
)

/**
 * Prazo para vender cliente do Bolsão (issue #245): o cliente que saiu do Bolsão volta para lá no dia `ate`
 * sem venda. Congelado na entrada; limpo na venda pela dona ou em qualquer troca de dono.
 */
const portfolioSaleTrialSchema = new Schema(
    {
        desde: { type: Date, required: true },
        ate: { type: Date, required: true },
        dias: { type: Number, required: true },
        diasAviso: { type: Number, required: true },
        avisadoEm: { type: Date, default: null },
    },
    { _id: false },
)

/**
 * Classificação do Agente Classificador (issue #45), gravada pela classificação (só o que mudou). `null` =
 * nunca classificado ("Sem classe" até a próxima). `classeNotaMin` ordena as listas (-1 = sem classe).
 * `mudanca` é a última troca de classe ("Era {classe} até {data}.").
 */
const clientClassificadorSchema = new Schema(
    {
        nota: { type: Number, default: null },
        sinais: { type: Schema.Types.Mixed, default: null },
        classeId: { type: Schema.Types.ObjectId, default: null },
        classeNotaMin: { type: Number, default: -1 },
        recompra: { type: String, default: "sem_ciclo" },
        proximaCompraEm: { type: Date, default: null },
        classificadoEm: { type: Date, required: true },
        mudanca: {
            type: new Schema({ deId: { type: Schema.Types.ObjectId, default: null }, deNome: { type: String, required: true }, deCor: { type: String, required: true }, em: { type: Date, required: true } }, { _id: false }),
            default: null,
        },
    },
    { _id: false },
)

/**
 * Importância do cliente (issue #87), gravada pelo cálculo diário e ao mudar os cortes (só o que mudou).
 * `ordem` (1 Alta … 4 Sem compra) ordena a Prioridade da Minha carteira; `null` = ainda não calculado
 * (tratado como Sem compra).
 */
const clientImportanceSchema = new Schema(
    {
        nivel: { type: String, enum: [...IMPORTANCE_LEVELS], required: true },
        ordem: { type: Number, required: true },
        faturamento12m: { type: Number, default: 0 },
        calculadaEm: { type: Date, required: true },
    },
    { _id: false },
)

const clientLocationSchema = new Schema(
    {
        latitude: { type: Number, required: true },
        longitude: { type: Number, required: true },
        origem: { type: String, enum: ["checkin", "manual"], required: true },
        atualizadoEm: { type: Date, required: true },
        porId: { type: Schema.Types.ObjectId, ref: "User", default: null },
    },
    { _id: false },
)

/**
 * Cliente trazido pelo Agente Garimpeiro (ZC-50): a execução que o cadastrou e, depois de desqualificado, o motivo que
 * o barra para garimpagens futuras (arquivar o motivo não devolve o cliente).
 */
const clientGarimpagemSchema = new Schema(
    {
        runId: { type: Schema.Types.ObjectId, required: true },
        em: { type: Date, required: true },
        barrada: {
            type: new Schema({ motivoId: { type: Schema.Types.ObjectId, required: true }, em: { type: Date, required: true }, por: { type: String, required: true } }, { _id: false }),
            default: null,
        },
    },
    { _id: false },
)

const clientSchema = new Schema(
    {
        companyId: { type: Schema.Types.ObjectId, ref: "Company", required: true },
        /** Opcional no cadastro manual (ZC-43): `null` = cliente sem CNPJ/CPF. Único na empresa só quando existe. */
        documento: { type: String, default: null, match: [/^(\d{11}|\d{14})$/, "Documento inválido"] },
        /**
         * Tipo de pessoa escolhido no cadastro (ZC-43). Registros antigos não têm o campo: o tipo deles é deduzido do
         * documento na leitura (`clientTipoPessoa`). Sem default: `null` reprovaria no `enum`.
         */
        tipoPessoa: { type: String, enum: ["pf", "pj"] },
        razaoSocial: {
            type: String,
            required: [true, "Razão social é obrigatória"],
            trim: true,
            maxlength: [200, "Razão social não pode exceder 200 caracteres"],
        },
        nomeFantasia: { type: String, trim: true, default: null, maxlength: 200 },
        /**
         * PJ cadastrada sem razão social (ZC-43): `razaoSocial` guarda a cópia do nome fantasia e acompanha a fantasia
         * renomeada. Marcado só quando a cópia é feita; razão social igual à fantasia digitada pela pessoa não é cópia.
         */
        razaoSocialDaFantasia: { type: Boolean, default: false },
        cidade: { type: String, trim: true, default: "" },
        uf: { type: String, trim: true, uppercase: true, default: "" },
        // Opcional: empresas sem filiais têm clientes sem filial (com filiais, o serviço exige uma).
        filialId: { type: Schema.Types.ObjectId, ref: "Branch", default: null },
        vendedorId: { type: Schema.Types.ObjectId, ref: "User", default: null },
        optOut: { type: optOutSchema, default: null },
        busca: { type: String, default: "" },
        /** Data da última compra (vem do ERP); a situação de compra sai dela e da regra da filial/empresa (`clients/constants`). */
        ultimaCompraEm: { type: Date, default: null },
        /**
         * Para as tags de perfil de compra: frequência média de compra em dias (12 e 24 meses; `null` = menos
         * de 2 dias com compra) e a primeira compra, recalculadas pelas compras guardadas.
         */
        frequenciaCompra12mDias: { type: Number, default: null },
        frequenciaCompra24mDias: { type: Number, default: null },
        primeiraCompraEm: { type: Date, default: null },
        /**
         * Total comprado em 12 meses informado pela fonte (API de entrada, `faturamento12m`): base do
         * faturamento da Importância (#87).
         */
        totalCompra12m: { type: Number, default: null },
        /** E-mail e endereço (cadastro no CRM ou, no cliente da fonte, somente leitura). */
        email: { type: String, trim: true, lowercase: true, default: null },
        endereco: { type: clientAddressSchema, default: null },
        /** `null` = cliente só do CRM (cadastro ou planilha). Campos da fonte ficam somente leitura. */
        externo: { type: clientExternalSchema, default: null },
        /** Campos personalizados da empresa: `{ chave: valor }`, validados contra `custom_fields`. */
        campos: { type: Schema.Types.Mixed, default: {} },
        /** Trocas manuais de filial, da mais antiga à mais recente. Com alguma, a sincronização da fonte não mexe mais na filial. */
        filialHistorico: { type: [branchChangeSchema], default: [] },
        bolsao: { type: clientBolsaoSchema, default: null },
        /** Trocas do vendedor dono, da mais antiga à mais recente (Histórico da carteira). */
        carteiraHistorico: { type: [portfolioChangeSchema], default: [] },
        /**
         * Último contato da carteira (issue #88): mensagem de uma pessoa no Atendimento, venda no CRM,
         * tarefa concluída ou a entrada na carteira atual. Com a última compra (ERP), decide a Devolução ao
         * Bolsão. `null` = ainda sem referência (a rotina da devolução calcula antes de contar).
         */
        carteiraContatoEm: { type: Date, default: null },
        carteiraAviso: { type: portfolioWarningSchema, default: null },
        carteiraTeste: { type: portfolioSaleTrialSchema, default: null },
        classificador: { type: clientClassificadorSchema, default: null },
        importancia: { type: clientImportanceSchema, default: null },
        /**
         * Localização do cliente (Visitas, issue #51): o primeiro check-in com localização de um cliente sem ela
         * (`checkin`) ou a correção na ficha por quem edita clientes (`manual`, auditada).
         */
        localizacao: { type: clientLocationSchema, default: null },
        /** Último check-out de visita realizada: ciclo de visita ("Visita vencida"). `null` = nunca visitado. */
        ultimaVisitaEm: { type: Date, default: null },
        garimpagem: { type: clientGarimpagemSchema, default: undefined },
    },
    { collection: "clients" },
)

clientSchema.plugin(auditPlugin)
// Documento único na empresa só quando existe: vários clientes sem documento convivem (ZC-43, migração
// `client-optional-document` troca o índice antigo, que contava os nulos).
clientSchema.index({ companyId: 1, documento: 1 }, { unique: true, partialFilterExpression: { documento: { $type: "string" } } })
clientSchema.index({ companyId: 1, filialId: 1, vendedorId: 1 })
clientSchema.index({ companyId: 1, busca: 1 })
clientSchema.index({ companyId: 1, ultimaCompraEm: 1 })
clientSchema.index({ companyId: 1, vendedorId: 1, "bolsao.desde": 1 })
// Minha carteira: clientes do vendedor pela última compra (ordem Prioridade e "Última compra").
clientSchema.index({ companyId: 1, vendedorId: 1, ultimaCompraEm: 1 })
// Devolução ao Bolsão (issue #88): clientes com dono pelo último contato.
clientSchema.index({ companyId: 1, vendedorId: 1, carteiraContatoEm: 1 })
// Prazo para vender cliente do Bolsão (issue #245): rotina de aviso e volta.
clientSchema.index({ companyId: 1, "carteiraTeste.ate": 1 }, { partialFilterExpression: { carteiraTeste: { $type: "object" } } })
// Classificador: filtros de classe/recompra e a ordem de Oportunidades (classe e nota).
clientSchema.index({ companyId: 1, "classificador.classeId": 1 })
// Importância (issue #87): Prioridade da Minha carteira, filtro e ordem "Faturamento em 12 meses".
clientSchema.index({ companyId: 1, vendedorId: 1, "importancia.ordem": 1, ultimaCompraEm: 1 })
clientSchema.index({ companyId: 1, "importancia.nivel": 1 })
// Visitas (issue #51): "Visita vencida" na Minha carteira e no Meu dia.
clientSchema.index({ companyId: 1, vendedorId: 1, ultimaVisitaEm: 1 })
clientSchema.index({ companyId: 1, vendedorId: 1, "importancia.faturamento12m": -1 })
clientSchema.index({ companyId: 1, "classificador.recompra": 1, "classificador.classeNotaMin": -1, "classificador.nota": -1 })
clientSchema.index(
    { companyId: 1, "externo.fonteId": 1, "externo.codigo": 1 },
    { partialFilterExpression: { "externo.codigo": { $type: "string" } }, name: "client_externo_codigo" },
)

export type IClient = InferSchemaType<typeof clientSchema> & { _id: Types.ObjectId }

export const Client: Model<IClient> = (mongoose.models.Client as Model<IClient>) || mongoose.model<IClient>("Client", clientSchema)
