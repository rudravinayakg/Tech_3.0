import mongoose from 'mongoose';

const detectedCategorySchema = new mongoose.Schema(
  {
    category: String,
    label: String,
    confidence: Number,
    severity: String,
    matchedPhrases: [String],
    explanation: String
  },
  { _id: false }
);

const incidentSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    sessionId: { type: mongoose.Schema.Types.ObjectId, ref: 'Session' },
    source: { type: String, default: 'text_input' },
    transcript: { type: String, required: true },
    riskScore: { type: Number, required: true, min: 0, max: 100 },
    riskLevel: { type: String, enum: ['Low', 'Medium', 'High'], required: true },
    confidenceScore: { type: Number, min: 0, max: 1, default: null },
    detectedCategories: [detectedCategorySchema],
    evidence: { type: [String], default: [] },
    explanation: { type: String, default: '' },
    summary: { type: String, default: '' },
    overallAssessment: { type: String, default: '' },
    transcriptionMode: { type: String, default: '' },
    status: {
      type: String,
      enum: ['flagged', 'reviewed', 'reported', 'safe'],
      default: 'flagged'
    },
    contentHash: { type: String, default: '', index: true },
    recommendedActions: [String],
    callerInfo: { type: String, default: '' },
    platform: { type: String, default: '' },
    notes: { type: String, default: '' },
    preservedForReport: { type: Boolean, default: false },
    location: {
      lat: Number,
      lng: Number,
      address: String
    },
    audioSnippet: { type: String, default: '' },
    riskContext: { type: mongoose.Schema.Types.Mixed, default: null },
    helplineReference: { type: String, default: '' }
  },
  { timestamps: true }
);

incidentSchema.index({ userId: 1, createdAt: -1 });
incidentSchema.index({ userId: 1, sessionId: 1, createdAt: -1 });
incidentSchema.index({ userId: 1, contentHash: 1, createdAt: -1 });

export const Incident = mongoose.models.Incident || mongoose.model('Incident', incidentSchema);
