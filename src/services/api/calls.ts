// src/services/api/calls.ts
import api from './client';

export const getIceServers = () => api.get('/calls/ice-servers');

export const getPendingCall = () => api.get('/calls/pending');

export const getCallHistory = () => api.get('/calls/history');
