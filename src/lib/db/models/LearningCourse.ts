import mongoose, { Schema, type InferSchemaType, type Model, type Types } from "mongoose"

export const COURSE_STATUS = ["rascunho", "publicado", "arquivado"] as const
export type CourseStatus = (typeof COURSE_STATUS)[number]

/**
 * Curso do Aprender (GLOBAL, sem `companyId`). O acesso é a soma de duas listas, empresas e perfis, menos as exceções
 * (`canSeeCourse`). Os perfis ficam AQUI, no curso: a tela Perfis lê e grava esta mesma lista.
 * `excecoes`: pares (empresa, perfil) bloqueados, por exemplo "o perfil 4 não vê o curso na empresa B".
 */
const learningCourseSchema = new Schema(
    {
        slug: { type: String, required: true, unique: true, trim: true, lowercase: true, maxlength: 40 },
        titulo: { type: String, required: true, trim: true, maxlength: 80 },
        descricao: { type: String, trim: true, maxlength: 200, default: "" },
        categoriaId: { type: Schema.Types.ObjectId, ref: "LearningCategory", required: true },
        icone: { type: String, trim: true, default: "" },
        /** `null` = usa a capa da primeira aula publicada. */
        capa: { type: { key: String, nomeArquivo: String }, default: null, _id: false },
        boasVindas: { type: Boolean, default: false },
        status: { type: String, enum: COURSE_STATUS, default: "rascunho" },
        ordem: { type: Number, default: 0 },
        empresas: {
            type: { todas: { type: Boolean, default: true }, ids: { type: [Schema.Types.ObjectId], default: [] } },
            default: () => ({ todas: true, ids: [] }),
            _id: false,
        },
        perfis: { type: [Schema.Types.ObjectId], default: [] },
        excecoes: {
            type: [{ empresaId: { type: Schema.Types.ObjectId, required: true }, perfilId: { type: Schema.Types.ObjectId, required: true } }],
            default: [],
            _id: false,
        },
        publicadoEm: { type: Date, default: null },
        arquivadoEm: { type: Date, default: null },
        createdBy: { type: String },
        updatedBy: { type: String },
    },
    { collection: "learning_courses", timestamps: true },
)

learningCourseSchema.index({ ordem: 1 })
// Só um curso carrega a marca de boas-vindas.
learningCourseSchema.index({ boasVindas: 1 }, { unique: true, partialFilterExpression: { boasVindas: true } })

export type ILearningCourse = InferSchemaType<typeof learningCourseSchema> & { _id: Types.ObjectId }

export const LearningCourse: Model<ILearningCourse> =
    (mongoose.models.LearningCourse as Model<ILearningCourse>) || mongoose.model<ILearningCourse>("LearningCourse", learningCourseSchema)
