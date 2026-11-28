import mongoose, { Schema, type InferSchemaType, type Model } from 'mongoose';

const refreshTokenSchema = new Schema(
  {
    token: { type: String, required: true, index: true },
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true },
);

export type RefreshToken = InferSchemaType<typeof refreshTokenSchema>;

// Reuse the existing model if it was already compiled (e.g. hot reload / serverless)
export const RefreshTokenModel: Model<RefreshToken> =
  (mongoose.models.RefreshToken as Model<RefreshToken>) ||
  mongoose.model<RefreshToken>('RefreshToken', refreshTokenSchema);

export default RefreshTokenModel;
