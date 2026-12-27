import { Linking } from 'react-native';
import { create } from 'zustand';
import * as backupsApi from '../services/api/backups';
import { BackupDriveFile, BackupJob } from '../types';
import { useChatStore } from './useChatStore';

const mapJob = (raw: any): BackupJob => ({
  id: String(raw._id || raw.id || raw.jobId || ''),
  type: raw.type === 'restore' ? 'restore' : 'backup',
  provider: raw.provider === 'local' ? 'local' : 'google_drive',
  status: raw.status || 'queued',
  progress:
    typeof raw.progress === 'number'
      ? Math.max(0, Math.min(100, raw.progress))
      : raw.status === 'completed'
        ? 100
        : 0,
  stage: raw.stage,
  message: raw.message,
  error: raw.error,
  fileName: raw.fileName || raw.result?.fileName,
  sizeBytes:
    typeof raw.sizeBytes === 'number'
      ? raw.sizeBytes
      : typeof raw.result?.sizeBytes === 'number'
        ? raw.result.sizeBytes
        : undefined,
  createdAt: raw.createdAt,
  completedAt: raw.completedAt,
});

const mapDriveFile = (raw: any): BackupDriveFile => ({
  id: String(raw.id || raw.fileId || raw._id || ''),
  name: raw.name || 'mychat-backup.mcbackup',
  sizeBytes:
    typeof raw.size === 'number'
      ? raw.size
      : typeof raw.size === 'string'
        ? Number(raw.size) || undefined
        : typeof raw.sizeBytes === 'number'
          ? raw.sizeBytes
          : undefined,
  createdTime: raw.createdTime,
  modifiedTime: raw.modifiedTime,
});

interface BackupStoreState {
  driveConnected: boolean;
  driveEmail?: string;
  driveFiles: BackupDriveFile[];
  activeJob: BackupJob | null;
  jobs: BackupJob[];
  loading: boolean;

  loadOverview: () => Promise<void>;
  connectGoogleDrive: () => Promise<void>;
  disconnectGoogleDrive: () => Promise<void>;
  deleteDriveFile: (fileId: string) => Promise<void>;
  runBackup: (payload: {
    provider: 'google_drive' | 'local';
    includeMedia?: boolean;
    passphrase?: string;
  }) => Promise<BackupJob | null>;
  restoreFromGoogleDrive: (
    fileId: string,
    passphrase?: string,
  ) => Promise<BackupJob | null>;
  restoreFromLocalFile: (
    uri: string,
    fileName: string,
    mimeType?: string,
    passphrase?: string,
  ) => Promise<BackupJob | null>;
  cancelActiveJob: () => Promise<void>;

  // Socket handlers
  handleBackupProgress: (payload: any) => void;
  handleBackupCompleted: (payload: any) => void;
  handleBackupFailed: (payload: any) => void;
  handleBackupCancelled: (payload: any) => void;
  reset: () => void;
}

export const useBackupStore = create<BackupStoreState>((set, get) => ({
  driveConnected: false,
  driveEmail: undefined,
  driveFiles: [],
  activeJob: null,
  jobs: [],
  loading: false,

  loadOverview: async () => {
    set({ loading: true });
    try {
      const [statusRes, activeRes, jobsRes] = await Promise.allSettled([
        backupsApi.getGoogleDriveStatus(),
        backupsApi.getActiveBackupJob(),
        backupsApi.getBackupJobs(),
      ]);

      let driveConnected = false;
      let driveEmail: string | undefined;
      if (statusRes.status === 'fulfilled') {
        const d = statusRes.value.data;
        driveConnected = Boolean(d?.connected);
        driveEmail = d?.email || d?.accountEmail;
      }

      let activeJob: BackupJob | null = null;
      if (activeRes.status === 'fulfilled') {
        const rawActive = activeRes.value.data?.job ?? activeRes.value.data;
        if (rawActive && (rawActive._id || rawActive.id || rawActive.jobId)) {
          activeJob = mapJob(rawActive);
        }
      }

      let jobs: BackupJob[] = [];
      if (jobsRes.status === 'fulfilled') {
        const rawJobs = Array.isArray(jobsRes.value.data?.jobs)
          ? jobsRes.value.data.jobs
          : Array.isArray(jobsRes.value.data)
            ? jobsRes.value.data
            : [];
        jobs = rawJobs.map(mapJob).filter((j: BackupJob) => Boolean(j.id));
      }

      let driveFiles: BackupDriveFile[] = [];
      if (driveConnected) {
        try {
          const filesRes = await backupsApi.getGoogleDriveFiles();
          const rawFiles = Array.isArray(filesRes.data?.files)
            ? filesRes.data.files
            : Array.isArray(filesRes.data)
              ? filesRes.data
              : [];
          driveFiles = rawFiles
            .map(mapDriveFile)
            .filter((f: BackupDriveFile) => Boolean(f.id));
        } catch {
          // ignore
        }
      }

      set({
        driveConnected,
        driveEmail,
        driveFiles,
        activeJob,
        jobs,
      });
    } finally {
      set({ loading: false });
    }
  },

  connectGoogleDrive: async () => {
    const { data } = await backupsApi.getGoogleDriveAuthUrl();
    const url = data?.url || data?.authUrl;
    if (!url) {
      throw new Error('Không lấy được liên kết xác thực Google Drive.');
    }
    await Linking.openURL(url);
  },

  disconnectGoogleDrive: async () => {
    await backupsApi.disconnectGoogleDrive();
    set({
      driveConnected: false,
      driveEmail: undefined,
      driveFiles: [],
    });
  },

  deleteDriveFile: async (fileId: string) => {
    await backupsApi.deleteGoogleDriveFile(fileId);
    set((s) => ({
      driveFiles: s.driveFiles.filter((f) => f.id !== fileId),
    }));
  },

  runBackup: async (payload) => {
    const { data } = await backupsApi.runBackup(payload);
    const rawJob = data?.job ?? data;
    if (rawJob && (rawJob._id || rawJob.id || rawJob.jobId)) {
      const job = mapJob(rawJob);
      set((s) => ({
        activeJob: job,
        jobs: [job, ...s.jobs.filter((j) => j.id !== job.id)],
      }));
      return job;
    }
    return null;
  },

  restoreFromGoogleDrive: async (fileId, passphrase) => {
    const { data } = await backupsApi.restoreFromGoogleDrive({
      fileId,
      ...(passphrase ? { passphrase } : {}),
    });
    const rawJob = data?.job ?? data;
    if (rawJob && (rawJob._id || rawJob.id || rawJob.jobId)) {
      const job = mapJob({ ...rawJob, type: 'restore', provider: 'google_drive' });
      set((s) => ({
        activeJob: job,
        jobs: [job, ...s.jobs.filter((j) => j.id !== job.id)],
      }));
      return job;
    }
    return null;
  },

  restoreFromLocalFile: async (uri, fileName, mimeType, passphrase) => {
    const { data } = await backupsApi.restoreFromLocalFile(
      uri,
      fileName,
      mimeType,
      passphrase,
    );
    const rawJob = data?.job ?? data;
    if (rawJob && (rawJob._id || rawJob.id || rawJob.jobId)) {
      const job = mapJob({ ...rawJob, type: 'restore', provider: 'local' });
      set((s) => ({
        activeJob: job,
        jobs: [job, ...s.jobs.filter((j) => j.id !== job.id)],
      }));
      return job;
    }
    return null;
  },

  cancelActiveJob: async () => {
    const job = get().activeJob;
    if (!job?.id) return;
    await backupsApi.cancelBackupJob(job.id);
    get().handleBackupCancelled({ jobId: job.id });
  },

  handleBackupProgress: (payload) => {
    const id = String(payload?.jobId || payload?._id || payload?.id || '');
    if (!id) return;
    set((s) => {
      const base =
        s.activeJob?.id === id
          ? s.activeJob
          : s.jobs.find((j) => j.id === id) ?? mapJob(payload);
      const updated: BackupJob = {
        ...base,
        status: 'running',
        progress:
          typeof payload?.progress === 'number'
            ? Math.max(0, Math.min(100, payload.progress))
            : base.progress,
        stage: payload?.stage ?? base.stage,
        message: payload?.message ?? base.message,
      };
      return {
        activeJob: updated,
        jobs: [updated, ...s.jobs.filter((j) => j.id !== id)],
      };
    });
  },

  handleBackupCompleted: (payload) => {
    const id = String(payload?.jobId || payload?._id || payload?.id || '');
    if (!id) return;
    const prev =
      get().activeJob?.id === id
        ? get().activeJob
        : get().jobs.find((j) => j.id === id);
    const completed: BackupJob = {
      ...(prev ?? mapJob(payload)),
      status: 'completed',
      progress: 100,
      message: payload?.message || 'Hoàn tất',
      fileName: payload?.fileName || payload?.result?.fileName || prev?.fileName,
      sizeBytes:
        payload?.sizeBytes ?? payload?.result?.sizeBytes ?? prev?.sizeBytes,
      completedAt: new Date().toISOString(),
    };
    set((s) => ({
      activeJob: s.activeJob?.id === id ? null : s.activeJob,
      jobs: [completed, ...s.jobs.filter((j) => j.id !== id)],
    }));

    // Nếu vừa khôi phục xong -> đồng bộ lại hội thoại & tin nhắn mới nhất
    if (completed.type === 'restore') {
      useChatStore.getState().syncAll();
    } else if (completed.provider === 'google_drive') {
      get().loadOverview();
    }
  },

  handleBackupFailed: (payload) => {
    const id = String(payload?.jobId || payload?._id || payload?.id || '');
    if (!id) return;
    set((s) => {
      const prev =
        s.activeJob?.id === id
          ? s.activeJob
          : s.jobs.find((j) => j.id === id);
      const failed: BackupJob = {
        ...(prev ?? mapJob(payload)),
        status: 'failed',
        error: payload?.error || payload?.message || 'Thao tác thất bại',
      };
      return {
        activeJob: s.activeJob?.id === id ? null : s.activeJob,
        jobs: [failed, ...s.jobs.filter((j) => j.id !== id)],
      };
    });
  },

  handleBackupCancelled: (payload) => {
    const id = String(payload?.jobId || payload?._id || payload?.id || '');
    if (!id) return;
    set((s) => {
      const prev =
        s.activeJob?.id === id
          ? s.activeJob
          : s.jobs.find((j) => j.id === id);
      const cancelled: BackupJob = {
        ...(prev ?? mapJob(payload)),
        status: 'cancelled',
        message: 'Đã hủy',
      };
      return {
        activeJob: s.activeJob?.id === id ? null : s.activeJob,
        jobs: [cancelled, ...s.jobs.filter((j) => j.id !== id)],
      };
    });
  },

  reset: () =>
    set({
      driveConnected: false,
      driveEmail: undefined,
      driveFiles: [],
      activeJob: null,
      jobs: [],
      loading: false,
    }),
}));
