import mongoose, { Schema, type AggregatePaginateModel, type InferSchemaType } from 'mongoose';
import aggregatePaginate from 'mongoose-aggregate-paginate-v2';

// Every reading a board sends (the history).
// Stored as a MongoDB time-series collection: built for sensor data over time.
const readingSchema = new Schema(
  {
    timestamp: { type: Date, required: true }, // when the server received it
    device: { type: Schema.Types.ObjectId, ref: 'Device', required: true },
    percent: { type: Number, required: true },
    ml: { type: Number, required: true },
    heightCm: { type: Number, required: true },
    distanceMm: { type: Number, required: true },
  },
  {
    timeseries: {
      timeField: 'timestamp',
      metaField: 'device', // readings are grouped per device
      granularity: 'minutes',
    },
    versionKey: false,
  },
);

// Adds ReadingModel.aggregatePaginate(pipeline, { page, limit })
readingSchema.plugin(aggregatePaginate);

export type Reading = InferSchemaType<typeof readingSchema>;

// Reuse the existing model if it was already compiled (e.g. hot reload)
export const ReadingModel: AggregatePaginateModel<Reading> =
  (mongoose.models.Reading as AggregatePaginateModel<Reading>) ||
  mongoose.model<Reading, AggregatePaginateModel<Reading>>('Reading', readingSchema);

export default ReadingModel;
