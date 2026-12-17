import mongoose from 'mongoose';

const alertSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    incidentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Incident', required: true },
    title: { type: String, required: true },
    riskScore: { type: Number, required: true },
    riskLevel: { type: String, enum: ['Medium', 'High'], required: true },
    detectedLabels: [String],
    recommendedActions: [String],
    acknowledged: { type: Boolean, default: false }
  },
  { timestamps: true }
);

export const Alert = mongoose.models.Alert || mongoose.model('Alert', alertSchema);
