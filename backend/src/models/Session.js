import mongoose from 'mongoose';

const sessionSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    sourceType: {
      type: String,
      enum: ['microphone', 'text', 'audio_upload'],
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
    startedAt: { type: Date, default: Date.now },
    endedAt: { type: Date }
  },
  { timestamps: true }
);

export const Session = mongoose.models.Session || mongoose.model('Session', sessionSchema);
