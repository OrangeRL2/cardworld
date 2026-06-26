import mongoose, { Schema } from 'mongoose';

const CardSchema = new Schema({ name: String, rarity: String, count: { type: Number, default: 1 }, locked: Boolean, firstAcquiredAt: Date, lastAcquiredAt: Date }, { _id: false });
const UserSchema = new Schema({ id: { type: String, index: true }, userId: { type: String, index: true }, discordId: { type: String, index: true }, displayName: String, cards: { type: [CardSchema], default: [] } }, { timestamps: true, strict: false });
export const User = mongoose.models.User || mongoose.model('User', UserSchema);
export default User;
