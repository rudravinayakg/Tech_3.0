import mongoose from 'mongoose';

const sessionSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    sourceType: {
      type: String,
      enum: ['microphone', 'text', 'audio_upload', 'call', 'message'],
      default: 'microphone'
    },
    status: {
      type: String,
      enum: ['active', 'stopped'],
      default: 'active'
    },
    deviceInfo: { type: String, default: 'Web Browser' },
    maxRiskScore: { type: Number, default: 0 },
    transcriptHistory: [
      {
        text: String,
        riskScore: Number,
        timestamp: { type: Date, default: Date.now }
      }
    ],
    timeline: [
      {
        timestamp: { type: Date, default: Date.now },
        riskScore: Number,
        riskLevel: String,
        source: String,
        event: String,
        summary: String
      }
    ],
    summaryReport: { type: mongoose.Schema.Types.Mixed, default: null },
    startedAt: { type: Date, default: Date.now },
    endedAt: { type: Date }
  },
  { timestamps: true }
);

sessionSchema.index({ userId: 1, startedAt: -1 });
sessionSchema.index({ userId: 1, status: 1 });

export const Session = mongoose.models.Session || mongoose.model('Session', sessionSchema);
