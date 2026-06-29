import mongoose, { Schema } from 'mongoose';

const AvatarSchema = new Schema({
  bodyId:{type:String,default:'default'}, faceId:{type:String,default:'neutral'}, hairId:{type:String,default:'short-side-tail'},
  outfitId:{type:String,default:'plaid-idol'}, bottomId:{type:String,default:'default-pants'}, accessoryIds:{type:[String],default:['star-pin']},
  paletteId:{type:String,default:'comet-blue'}, animationSetId:{type:String,default:'standard'}
}, { _id:false, strict:false });

const OwnedFurnitureSchema = new Schema({
  furnitureId: { type: String, required: true },
  count: { type: Number, default: 1 }
}, { _id: false });

const PlacedFurnitureSchema = new Schema({
  instanceId: { type: String, required: true },
  furnitureId: { type: String, required: true },
  mapId: { type: String, required: true },
  x: { type: Number, required: true },
  y: { type: Number, required: true },
  rotation: { type: Number, default: 0 }
}, { _id: false });

const GameProfileSchema = new Schema({
  userId:{type:String,required:true,unique:true,index:true},
  displayName:{type:String,required:true},
  avatar:{type:AvatarSchema,default:()=>({})},
  currentMapId:{type:String,default:'town_square'},
  position:{x:{type:Number,default:512},y:{type:Number,default:390}},
  progressFlags:{type:[String],default:[]},
  keyItems:{type:[String],default:[]},
  currencies:{
    holoCoins:{type:Number,default:0},
    // temporary migration fallback; norm() exposes holoCoins even if legacy arcadeCoins exists
    arcadeCoins:{type:Number,default:0}
  },
  ownedFurniture:{type:[OwnedFurnitureSchema],default:[]},
  placedFurniture:{type:[PlacedFurnitureSchema],default:[]}
}, { timestamps:true });

export const GameProfile = mongoose.models.GameProfile || mongoose.model('GameProfile', GameProfileSchema);
