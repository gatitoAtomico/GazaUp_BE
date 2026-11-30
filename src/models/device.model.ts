import mongoose, { Schema, type InferSchemaType, type Model } from 'mongoose';

const deviceSchema = new Schema(
  {
    // The ID the board sends, e.g. "esp-2e8d7e" (from ESP.getChipId())
    deviceId: { type: String, required: true, unique: true, lowercase: true, trim: true },
    // Friendly name chosen by the user, e.g. "Kitchen"
    name: { type: String, required: true, trim: true },
    // The user who registered this device
    owner: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    // Copy of the most recent reading, so the dashboard needs only one lookup
    lastReading: {
      percent: Number,
      ml: Number,
      heightCm: Number,
      distanceMm: Number,
      at: Date,
    },
  },
  { timestamps: true },
);

export type Device = InferSchemaType<typeof deviceSchema>;

// Reuse the existing model if it was already compiled (e.g. hot reload)
export const DeviceModel: Model<Device> =
  (mongoose.models.Device as Model<Device>) || mongoose.model<Device>('Device', deviceSchema);

export default DeviceModel;
