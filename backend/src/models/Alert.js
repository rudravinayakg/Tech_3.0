import mongoose from 'mongoose';

const alertSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    incidentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Incident', required: true },
    sessionId: { type: mongoose.Schema.Types.ObjectId, ref: 'Session' },
    title: { type: String, required: true },
    riskScore: { type: Number, required: true },
    riskLevel: { type: String, enum: ['Low', 'Medium', 'High', 'Critical'], required: true },
    severityTier: { type: String, enum: ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'], default: 'HIGH' },
    detectedLabels: [String],
    detectedCategories: { type: [mongoose.Schema.Types.Mixed], default: [] },
    confidenceScore: { type: Number, default: null },
    evidence: { type: [String], default: [] },
    transcriptExcerpt: { type: String, default: '' },
    explanation: { type: String, default: '' },
    source: { type: String, default: '' },
    recommendedActions: [String],
    acknowledged: { type: Boolean, default: false },
    escalated: { type: Boolean, default: false },
    autoNotifiedContacts: [mongoose.Schema.Types.Mixed]
  },
  { timestamps: true }
);

alertSchema.index({ userId: 1, createdAt: -1 });
alertSchema.index({ userId: 1, incidentId: 1 });

export const Alert = mongoose.models.Alert || mongoose.model('Alert', alertSchema);
