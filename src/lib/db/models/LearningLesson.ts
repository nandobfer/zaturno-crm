import mongoose, { Schema, type InferSchemaType, type Model, type Types } from "mongoose"

export const LESSON_STATUS = ["rascunho", "publicada", "arquivada"] as const
export type LessonStatus = (typeof LESSON_STATUS)[number]

const learnedSchema = new Schema({ titulo: { type: String, trim: true, maxlength: 60, default: "" }, detalhe: { type: String, trim: true, maxlength: 160, default: "" } }, { _id: false })
const chapterSchema = new Schema({ titulo: { type: String, trim: true, maxlength: 80, required: true }, inicioSegundos: { type: Number, min: 0, required: true } }, { _id: false })

/** Aula de um curso do Aprender (GLOBAL). O vídeo e as capas ficam no S3, só as chaves vêm aqui. */
const learningLessonSchema = new Schema(
    {
        cursoId: { type: Schema.Types.ObjectId, ref: "LearningCourse", required: true },
        ordem: { type: Number, default: 0 },
        titulo: { type: String, trim: true, maxlength: 80, default: "" },
        descricao: { type: String, trim: true, maxlength: 240, default: "" },
        aprendizados: { type: [learnedSchema], default: [] },
        /** Rotas do CRM sem o slug da empresa. Vazio = "Nenhuma (visão geral)". */
        telas: { type: [String], default: [] },
        video: {
            type: { key: String, nomeArquivo: String, tamanho: Number, duracaoSegundos: Number },
            default: null,
            _id: false,
        },
        quadroKey: { type: String, default: null },
        capa: { type: { key: String, origem: { type: String, enum: ["video", "enviada"] } }, default: null, _id: false },
        capitulos: { type: [chapterSchema], default: [] },
        status: { type: String, enum: LESSON_STATUS, default: "rascunho" },
        createdBy: { type: String },
        updatedBy: { type: String },
    },
    { collection: "learning_lessons", timestamps: true },
)

learningLessonSchema.index({ cursoId: 1, ordem: 1 })

export type ILearningLesson = InferSchemaType<typeof learningLessonSchema> & { _id: Types.ObjectId }

export const LearningLesson: Model<ILearningLesson> =
    (mongoose.models.LearningLesson as Model<ILearningLesson>) || mongoose.model<ILearningLesson>("LearningLesson", learningLessonSchema)
