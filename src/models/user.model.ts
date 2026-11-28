import mongoose, { Schema, type InferSchemaType, type Model } from 'mongoose';

const userSchema = new Schema(
  {
    username: { type: String, unique: true, required: true, trim: true },
    password: { type: String, required: true },
  },
  { timestamps: true }, // adds createdAt / updatedAt automatically
);

export type User = InferSchemaType<typeof userSchema>;

// Reuse the existing model if it was already compiled (e.g. hot reload / serverless)
export const UserModel: Model<User> =
  (mongoose.models.User as Model<User>) || mongoose.model<User>('User', userSchema);

export default UserModel;
