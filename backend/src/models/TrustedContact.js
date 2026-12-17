import mongoose from 'mongoose';

const trustedContactSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    name: { type: String, required: true, trim: true },
    relation: { type: String, required: true, trim: true },
    phone: { type: String, required: true, trim: true },
    email: { type: String, default: '', trim: true }
  },
  { timestamps: true }
);

export const TrustedContact =
  mongoose.models.TrustedContact || mongoose.model('TrustedContact', trustedContactSchema);
