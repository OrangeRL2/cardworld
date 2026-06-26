import type { Server as HttpServer } from 'http';
import { Server } from 'socket.io';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
const states = new Map<string, any>();
export function setupSocket(server: HttpServer) { const io = new Server(server, { cors: { origin: env.webUrl, credentials: true } });
  io.use((socket,next)=>{ try { const token = String(socket.handshake.auth?.token ?? ''); const p = jwt.verify(token, env.jwtSecret) as any; socket.data.userId = p.userId; socket.data.displayName = p.displayName; next(); } catch { next(new Error('unauthorized')); } });
  io.on('connection',(socket)=>{ const userId=socket.data.userId; const displayName=socket.data.displayName; socket.emit('presence:snapshot', [...states.values()]); socket.on('player:move',(s)=>{ const st={userId,displayName,avatar:s.avatar ?? {},...s}; states.set(userId,st); socket.broadcast.emit('player:moved',st); }); socket.on('disconnect',()=>{ states.delete(userId); socket.broadcast.emit('presence:left', userId); }); }); return io; }
