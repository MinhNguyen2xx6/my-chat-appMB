// src/services/api/backups.ts
import api from './client';
import { API_URL } from '../../config/constants';

// Google Drive OAuth2 & Files
export const getGoogleDriveStatus = () => api.get('/backups/google-drive/status');

export const getGoogleDriveAuthUrl = () =>
  api.get('/backups/google-drive/auth-url');

export const disconnectGoogleDrive = () => api.delete('/backups/google-drive');

export const getGoogleDriveFiles = () => api.get('/backups/google-drive/files');

export const deleteGoogleDriveFile = (fileId: string) =>
  api.delete(`/backups/google-drive/files/${encodeURIComponent(fileId)}`);

// Chạy sao lưu (Google Drive hoặc Local .mcbackup)
export const runBackup = (payload: {
  provider: 'google_drive' | 'local';
  includeMedia?: boolean;
  passphrase?: string;
}) => api.post('/backups/run', payload);

// URL tải bản sao lưu cục bộ (.mcbackup)
export const getLocalBackupDownloadUrl = (jobId: string) =>
  `${API_URL}/backups/local/${encodeURIComponent(jobId)}/download`;

// Khôi phục từ Google Drive
export const restoreFromGoogleDrive = (payload: {
  fileId: string;
  passphrase?: string;
}) => api.post('/backups/restore/google-drive', payload);

// Khôi phục từ tệp cục bộ (.mcbackup)
export const restoreFromLocalFile = (
  uri: string,
  fileName: string,
  mimeType?: string,
  passphrase?: string,
) => {
  const formData = new FormData();
  formData.append('file', {
    uri,
    type: mimeType || 'application/octet-stream',
    name: fileName || 'backup.mcbackup',
  } as any);
  if (passphrase) {
    formData.append('passphrase', passphrase);
  }
  return api.post('/backups/restore/local', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
    timeout: 180000,
  });
};

// Theo dõi & hủy job
export const getActiveBackupJob = () => api.get('/backups/jobs/active');

export const getBackupJobs = () => api.get('/backups/jobs');

export const getBackupJobById = (jobId: string) =>
  api.get(`/backups/jobs/${encodeURIComponent(jobId)}`);

export const cancelBackupJob = (jobId: string) =>
  api.post(`/backups/jobs/${encodeURIComponent(jobId)}/cancel`);
