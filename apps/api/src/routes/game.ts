import { Router } from 'express';
import type { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { GameProfile } from '../models/GameProfile.js';
import { User } from '../models/User.js';

export const gameRouter = Router();
type TokenPayload = { userId?: string; displayName?: string; id?: string; sub?: string; discordId?: string; username?: string };

function auth(req: Request, res: Response, next: NextFunction) {
  const header = req.headers.authorization ?? '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  if (!token) { res.status(401).json({ error: 'Missing bearer token' }); return; }
  try {
    const p = jwt.verify(token, env.jwtSecret) as TokenPayload;
    const userId = String(p.userId ?? p.discordId ?? p.id ?? p.sub ?? '');
    if (!userId) { res.status(401).json({ error: 'Token missing user id' }); return; }
    res.locals.userId = userId;
    res.locals.displayName = p.displayName ?? p.username ?? `Player ${userId.slice(-4)}`;
    next();
  } catch { res.status(401).json({ error: 'Invalid token' }); }
}

gameRouter.use(auth);

function norm(profile: any) {
  const o = profile?.toObject ? profile.toObject() : profile;
  o.progressFlags ??= [];
  o.keyItems ??= [];
  o.ownedFurniture ??= [];
  o.placedFurniture ??= [];
  const holoCoins = o.currencies?.holoCoins ?? o.currencies?.arcadeCoins ?? 0;
  o.currencies = { holoCoins };
  return o;
}

gameRouter.get('/me', async (_req, res, next) => {
  try {
    const userId=String(res.locals.userId);
    const profile=await GameProfile.findOne({userId}).lean();
    res.json({ userId, displayName: res.locals.displayName, profile: profile ? norm(profile) : null });
  } catch(e){ next(e); }
});

gameRouter.post('/profile', async (req,res,next)=>{
  try {
    const userId=String(res.locals.userId);
    const displayName=String(req.body.displayName ?? res.locals.displayName).slice(0,48);
    const profile=await GameProfile.findOneAndUpdate({userId},{$set:{userId,displayName,avatar:req.body.avatar ?? {}}},{new:true,upsert:true,setDefaultsOnInsert:true});
    res.json(norm(profile));
  } catch(e){ next(e); }
});

gameRouter.get('/inventory', async (_req,res,next)=>{
  try {
    const userId=String(res.locals.userId);
    const u=await User.findOne({$or:[{id:userId},{userId},{discordId:userId},{discord_id:userId},{discordID:userId},{user_id:userId}]}).select('cards -_id').lean();
    res.json((u?.cards ?? []).map((c:any)=>({...c,color:c.color ?? 'none'})));
  } catch(e){ next(e); }
});

gameRouter.post('/progress', async (req,res,next)=>{
  try {
    const userId=String(res.locals.userId);
    const p=req.body ?? {};
    const add:any={};
    const inc:any={};
    const set:any={};
    if(p.addFlags?.length) add.progressFlags={$each:p.addFlags};
    if(p.addKeyItems?.length) add.keyItems={$each:p.addKeyItems};
    const holoDelta = typeof p.currenciesDelta?.holoCoins === 'number'
      ? p.currenciesDelta.holoCoins
      : (typeof p.currenciesDelta?.arcadeCoins === 'number' ? p.currenciesDelta.arcadeCoins : undefined);
    if(typeof holoDelta === 'number') inc['currencies.holoCoins']=holoDelta;
    if(p.currentMapId) set.currentMapId=p.currentMapId;
    if(p.position) set.position=p.position;
    if(Array.isArray(p.setPlacedFurniture)) set.placedFurniture=p.setPlacedFurniture;

    const update:any={};
    if(Object.keys(add).length) update.$addToSet=add;
    if(Object.keys(inc).length) update.$inc=inc;
    if(Object.keys(set).length) update.$set=set;

    let profile:any=await GameProfile.findOneAndUpdate({userId},update,{new:true,upsert:true,setDefaultsOnInsert:true});

    if(Array.isArray(p.addFurniture) && p.addFurniture.length) {
      for (const item of p.addFurniture) {
        const furnitureId = String(item.furnitureId ?? '');
        const count = Math.max(1, Number(item.count ?? 1));
        if (!furnitureId) continue;
        const existing = await GameProfile.findOne({ userId, 'ownedFurniture.furnitureId': furnitureId });
        if (existing) {
          await GameProfile.updateOne({ userId, 'ownedFurniture.furnitureId': furnitureId }, { $inc: { 'ownedFurniture.$.count': count } });
        } else {
          await GameProfile.updateOne({ userId }, { $push: { ownedFurniture: { furnitureId, count } } });
        }
      }
      profile = await GameProfile.findOne({ userId });
    }

    res.json(norm(profile));
  } catch(e){ next(e); }
});

export default gameRouter;
