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
    detectedCategories: [detectedCategorySchema],
    recommendedActions: [String],
    callerInfo: { type: String, default: '' },
    platform: { type: String, default: '' },
    notes: { type: String, default: '' },
    preservedForReport: { type: Boolean, default: false }
  },
  { timestamps: true }
);

export const Incident = mongoose.models.Incident || mongoose.model('Incident', incidentSchema);
