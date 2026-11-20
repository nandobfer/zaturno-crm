import mongoose, { Schema, type InferSchemaType, type Model, type Types } from "mongoose"

/**
 * Progresso de uma pessoa numa aula (GLOBAL, por `userId`). A área dos alunos (#222) grava nela; o painel de cursos
 * só LÊ e ajusta (quem assistiu, troca de vídeo, exclusão). `maisAdianteSegundos` só cresce (`$max`) e a conclusão
 * só é feita por atualização condicional, para duas abas/dispositivos não se sobrescreverem.
 */
const learningProgressSchema = new Schema(
    {
        userId: { type: String, required: true },
        cursoId: { type: Schema.Types.ObjectId, ref: "LearningCourse", required: true },
        aulaId: { type: Schema.Types.ObjectId, ref: "LearningLesson", required: true },
        posicaoSegundos: { type: Number, default: 0 },
        maisAdianteSegundos: { type: Number, default: 0 },
        concluida: { type: Boolean, default: false },
        concluidaEm: { type: Date, default: null },
    },
    { collection: "learning_progress", timestamps: { createdAt: false, updatedAt: true } },
)

learningProgressSchema.index({ userId: 1, aulaId: 1 }, { unique: true })
learningProgressSchema.index({ aulaId: 1 })
learningProgressSchema.index({ cursoId: 1 })

export type ILearningProgress = InferSchemaType<typeof learningProgressSchema> & { _id: Types.ObjectId }

export const LearningProgress: Model<ILearningProgress> =
    (mongoose.models.LearningProgress as Model<ILearningProgress>) || mongoose.model<ILearningProgress>("LearningProgress", learningProgressSchema)
