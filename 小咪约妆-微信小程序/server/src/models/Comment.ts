import mongoose, { Schema, model, type Model, type Types } from 'mongoose'

export interface IComment {
  artworkId: Types.ObjectId
  userId: Types.ObjectId
  content: string
  deleted: boolean
  reportCount: number
  createdTime: Date
  updatedTime: Date
}

const commentSchema = new Schema<IComment>({
  artworkId: { type: Schema.Types.ObjectId, ref: 'Artwork', required: true, index: true },
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  content: { type: String, required: true, trim: true, maxlength: 500 },
  deleted: { type: Boolean, default: false, index: true },
  reportCount: { type: Number, default: 0, min: 0 },
}, { timestamps: { createdAt: 'createdTime', updatedAt: 'updatedTime' }, versionKey: false })

commentSchema.index({ artworkId: 1, deleted: 1, createdTime: -1 })

export const CommentModel: Model<IComment> = (mongoose.models.Comment as Model<IComment> | undefined) ?? model<IComment>('Comment', commentSchema)
