import mongoose from 'mongoose';

const ingestionMetaSchema = new mongoose.Schema(
  {
    source: { type: String, required: true, unique: true },
    lastAttemptAt: { type: Date, default: null },
    lastSuccessAt: { type: Date, default: null },
    status: {
      type: String,
      enum: ['idle', 'ok', 'rate_limited', 'error'],
      default: 'idle',
    },
    message: { type: String, default: '' },
    lastRecordCount: { type: Number, default: 0 },
    rateLimitRemaining: { type: Number, default: null },
    cooldownUntil: { type: Date, default: null },
  },
  {
    collection: 'ingestion_meta',
    timestamps: true,
    versionKey: false,
  }
);

export const IngestionMeta = mongoose.model('IngestionMeta', ingestionMetaSchema);
