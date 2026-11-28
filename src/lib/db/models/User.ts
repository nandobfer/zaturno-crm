import mongoose, { Schema, type InferSchemaType, type Model, type Types } from "mongoose"
import { auditPlugin } from "../plugins/audit.plugin"

/**
 * PERFIL do usuário (coleção GLOBAL `users`), com as ATRIBUIÇÕES (cargos e vínculos com
 * empresas/filiais) em `atribuicao` (store do `@nandobfer/perfix`). O `_id` é o id usado como
 * responsável nos dados de negócio; `authId` é o id da conta no Auth.js — igual a `String(_id)` em todo
 * perfil criado a partir do Auth.js (o `_id` é gerado antes do insert). `senhaHash` (bcrypt) nunca sai do
 * servidor (`select: false`); perfil criado pelo Google não tem senha.
 */
const userSchema = new Schema(
    {
        authId: { type: String, required: [true, "AuthId é obrigatório"], unique: true },
        senhaHash: { type: String, select: false, default: null },
        ativo: { type: Boolean, default: true },
        /**
         * Versão das sessões (ZC-71, como no Ciliar): o JWT guarda a do login e cada requisição confere. Sair
         * incrementa e encerra todas as sessões abertas da conta. Ausente = 0 (sessões de antes continuam valendo).
         */
        sessionVersion: { type: Number, default: 0 },
        /** `sub` estável da conta Google vinculada (ZC-71): o vínculo nunca é trocado por outra conta Google. */
        googleSub: { type: String, select: false, default: null },
        nome: {
            type: String,
            required: [true, "Nome é obrigatório"],
            trim: true,
            maxlength: [100, "Nome não pode exceder 100 caracteres"],
        },
        email: {
            type: String,
            required: [true, "E-mail é obrigatório"],
            trim: true,
            lowercase: true,
            unique: true,
            maxlength: [100, "E-mail não pode exceder 100 caracteres"],
            validate: {
                validator: (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v),
                message: "E-mail inválido",
            },
        },
        ultimaEmpresaId: { type: Schema.Types.ObjectId, ref: "Company", default: null },
        /** Chave S3 da foto enviada no "Meu perfil" (`users/{id}/foto-…`, #298); vazia = iniciais. */
        fotoKey: { type: String, trim: true, default: "" },
        /** Celular em E.164 só com dígitos: WhatsApp (resumo matinal, visitas…). */
        telefone: { type: String, trim: true, default: "" },
        ultimoAcesso: { type: Date, default: null },
        /** Último aceite dos termos de uso e da política de privacidade (ZC-9): versão e data/hora. `null` = nunca aceitou. */
        aceiteTermos: { type: new Schema({ versao: { type: Number, required: true }, aceitoEm: { type: Date, required: true } }, { _id: false }), default: null },
        /**
         * Falta criar a própria empresa (ZC-11): só o primeiro login com Google grava `true`; vira `false` quando a pessoa
         * cria a empresa em "Crie sua empresa". Conta criada pelo admin nunca tem a marca.
         */
        empresaPendente: { type: Boolean, default: false },
        /** Atribuição serializada do `@nandobfer/perfix`: `{ roles, extra: { empresas }, version }`. */
        atribuicao: { type: Schema.Types.Mixed, default: () => ({ roles: [], extra: { empresas: [] } }) },
    },
    { collection: "users" },
)

userSchema.plugin(auditPlugin)
userSchema.index({ ativo: 1, nome: 1 })
userSchema.index({ googleSub: 1 }, { unique: true, partialFilterExpression: { googleSub: { $type: "string" } } })

export type IUser = InferSchemaType<typeof userSchema> & { _id: Types.ObjectId }

export const User: Model<IUser> = (mongoose.models.User as Model<IUser>) || mongoose.model<IUser>("User", userSchema)
