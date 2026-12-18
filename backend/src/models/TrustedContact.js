import mongoose from 'mongoose';

const trustedContactSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    name: { type: String, required: true, trim: true },
    relation: { type: String, required: true, trim: true },
    phone: { type: String, required: true, trim: true },
    email: { type: String, default: '', trim: true },
    verified: { type: Boolean, default: false },
    verificationOtp: { type: String, default: '' },
    verificationToken: { type: String, default: '' },
    verifiedAt: { type: Date },
    notificationPreferences: {
      sms: { type: Boolean, default: true },
      push: { type: Boolean, default: true },
      call: { type: Boolean, default: false }
    }
  },
  { timestamps: true }
);

trustedContactSchema.index({ userId: 1, createdAt: -1 });

export const TrustedContact =
  mongoose.models.TrustedContact || mongoose.model('TrustedContact', trustedContactSchema);
