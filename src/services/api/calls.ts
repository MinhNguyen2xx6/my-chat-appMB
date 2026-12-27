// src/services/api/calls.ts
import api from './client';

export const getIceServers = () => api.get('/calls/ice-servers');

export const getPendingCall = () => api.get('/calls/pending');

export const getCallHistory = (before?: string, limit: number = 20) =>
  api.get('/calls/history', { params: { before, limit } });
