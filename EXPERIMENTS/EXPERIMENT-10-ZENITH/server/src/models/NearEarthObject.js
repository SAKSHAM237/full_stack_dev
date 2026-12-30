import mongoose from 'mongoose';

const nearEarthObjectSchema = new mongoose.Schema(
  {
    neoId: { type: String, required: true },
    name: { type: String, required: true },
    nasaJplUrl: { type: String, default: '' },
    absoluteMagnitudeH: { type: Number, default: null },
    estimatedDiameterMinM: { type: Number, default: null },
    estimatedDiameterMaxM: { type: Number, default: null },
    isPotentiallyHazardous: { type: Boolean, default: false, index: true },
    isSentryObject: { type: Boolean, default: false },
    closeApproachDate: { type: String, required: true, index: true },
    closeApproachDateFull: { type: String, default: null },
    closeApproachEpochMs: { type: Number, default: null },
    relativeVelocityKmh: { type: Number, default: null },
    relativeVelocityKps: { type: Number, default: null },
    missDistanceKm: { type: Number, default: null },
    missDistanceLunar: { type: Number, default: null },
    missDistanceAu: { type: Number, default: null },
    orbitingBody: { type: String, default: 'Earth' },
    fetchedAt: { type: Date, default: Date.now },
  },
  {
    collection: 'near_earth_objects',
    timestamps: true,
    versionKey: false,
  }
);

nearEarthObjectSchema.index({ neoId: 1, closeApproachDate: 1 }, { unique: true });
nearEarthObjectSchema.index({ closeApproachEpochMs: 1, missDistanceLunar: 1 });

export const NearEarthObject = mongoose.model('NearEarthObject', nearEarthObjectSchema);
