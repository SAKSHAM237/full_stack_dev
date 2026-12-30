import mongoose from 'mongoose';

const categorySchema = new mongoose.Schema(
  {
    id: { type: String, required: true },
    title: { type: String, required: true },
  },
  { _id: false }
);

const sourceSchema = new mongoose.Schema(
  {
    id: { type: String, required: true },
    url: { type: String, required: true },
  },
  { _id: false }
);

const naturalEventSchema = new mongoose.Schema(
  {
    eventId: { type: String, required: true, unique: true },
    title: { type: String, required: true },
    description: { type: String, default: '' },
    link: { type: String, default: '' },
    closed: { type: Date, default: null },
    categories: { type: [categorySchema], default: [] },
    sources: { type: [sourceSchema], default: [] },
    latitude: { type: Number, default: null },
    longitude: { type: Number, default: null },
    latestDate: { type: Date, default: null, index: true },
    magnitudeValue: { type: Number, default: null },
    magnitudeUnit: { type: String, default: null },
    geometryCount: { type: Number, default: 0 },
    fetchedAt: { type: Date, default: Date.now },
  },
  {
    collection: 'natural_events',
    timestamps: true,
    versionKey: false,
  }
);

naturalEventSchema.index({ 'categories.id': 1, latestDate: -1 });

export const NaturalEvent = mongoose.model('NaturalEvent', naturalEventSchema);
