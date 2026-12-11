import { ID } from 'appwrite';
import { getAppwriteServices, getFreshJwt } from './appwrite';

const CHUNK_SIZE = 5 * 1024 * 1024; // Appwrite standard 5 MB chunk size

export type UploadPhase = 'idle' | 'preparing' | 'uploading' | 'paused' | 'finalizing' | 'completed' | 'cancelled' | 'error';

export interface UploadProgressState {
  phase: UploadPhase;
  bytesUploaded: number;
  totalBytes: number;
  percent: number;
  speedBps: number;
  currentChunk: number;
  totalChunks: number;
  error?: string;
}

export class ResumableAppwriteUploader {
  private file: File;
  private bucketId: string;
  private fileId: string;
  private endpoint: string;
  private projectId: string;
  private chunkSize: number;
  private currentChunk = 0;
  private totalChunks: number;
  private bytesUploaded = 0;
  private isPaused = false;
  private isCancelled = false;
  private activeAbortController: AbortController | null = null;
  private onProgress: (state: UploadProgressState) => void;

  constructor(params: {
    file: File;
    bucketId: string;
    fileId: string;
    endpoint: string;
    projectId: string;
    onProgress: (state: UploadProgressState) => void;
  }) {
    this.file = params.file;
    this.bucketId = params.bucketId;
    this.fileId = params.fileId;
    this.endpoint = params.endpoint.replace(/\/$/, '');
    this.projectId = params.projectId;
    this.chunkSize = CHUNK_SIZE;
    this.totalChunks = Math.max(1, Math.ceil(this.file.size / this.chunkSize));
    this.onProgress = params.onProgress;
  }

  pause(): void {
    this.isPaused = true;
    this.activeAbortController?.abort();
    this.emit('paused', 0);
  }

  async resume(): Promise<string> {
    if (!this.isPaused || this.isCancelled) {
      throw new Error('Upload cannot be resumed.');
    }
    this.isPaused = false;
    return this.runUploadLoop();
  }

  cancel(): void {
    this.isCancelled = true;
    this.isPaused = false;
    this.activeAbortController?.abort();
    this.emit('cancelled', 0);
  }

  async start(): Promise<string> {
    this.isPaused = false;
    this.isCancelled = false;
    this.currentChunk = 0;
    this.bytesUploaded = 0;
    return this.runUploadLoop();
  }

  private emit(phase: UploadPhase, speedBps: number, error?: string): void {
    const percent =
      this.file.size > 0
        ? Math.min(100, Math.round((this.bytesUploaded / this.file.size) * 100))
        : 0;

    this.onProgress({
      phase,
      bytesUploaded: this.bytesUploaded,
      totalBytes: this.file.size,
      percent,
      speedBps,
      currentChunk: this.currentChunk,
      totalChunks: this.totalChunks,
      error,
    });
  }

  private async runUploadLoop(): Promise<string> {
    const uploadUrl = `${this.endpoint}/storage/buckets/${this.bucketId}/files`;
    let uploadedFileId = this.fileId;

    while (this.currentChunk < this.totalChunks) {
      if (this.isCancelled) {
        throw new Error('Upload cancelled by user.');
      }
      if (this.isPaused) {
        throw new Error('UPLOAD_PAUSED');
      }

      const start = this.currentChunk * this.chunkSize;
      const end = Math.min(start + this.chunkSize, this.file.size);
      const chunkBlob = this.file.slice(start, end, this.file.type);
      const chunkStartTime = Date.now();

      const jwt = await getFreshJwt();
      if (!jwt) {
        throw new Error('Your login session expired during upload. Please sign in again.');
      }

      const formData = new FormData();
      formData.append('fileId', this.fileId);
      const chunkFile = new File([chunkBlob], this.file.name, {
        type: this.file.type || 'video/mp4',
      });
      formData.append('file', chunkFile, this.file.name);

      this.activeAbortController = new AbortController();
      const headers: Record<string, string> = {
        'Accept': 'application/json',
        'X-Appwrite-Project': this.projectId,
        'X-Appwrite-JWT': jwt,
      };

      if (this.totalChunks > 1) {
        headers['Content-Range'] = `bytes ${start}-${end - 1}/${this.file.size}`;
        if (this.currentChunk > 0) {
          headers['x-appwrite-id'] = uploadedFileId;
        }
      }

      this.emit('uploading', 0);

      try {
        const resp = await fetch(uploadUrl, {
          method: 'POST',
          headers,
          body: formData,
          signal: this.activeAbortController.signal,
        });

        const rawText = await resp.text();
        let payload: { $id?: string; message?: string; code?: number } = {};
        try {
          payload = rawText ? (JSON.parse(rawText) as { $id?: string; message?: string; code?: number }) : {};
        } catch {
          payload = { message: rawText || undefined };
        }
        if (!resp.ok) {
          throw new Error(payload.message || `Cloud storage chunk upload failed (${resp.status}).`);
        }

        if (payload.$id) {
          uploadedFileId = payload.$id;
          this.fileId = payload.$id;
        }

        const elapsedSec = Math.max(0.05, (Date.now() - chunkStartTime) / 1000);
        const speedBps = (end - start) / elapsedSec;
        this.bytesUploaded = end;
        this.currentChunk += 1;
        this.emit('uploading', speedBps);
      } catch (err) {
        if (this.isPaused) {
          throw new Error('UPLOAD_PAUSED');
        }
        if (this.isCancelled) {
          throw new Error('Upload cancelled by user.');
        }
        throw err;
      }
    }

    return uploadedFileId;
  }
}

export async function uploadThumbnailToAppwrite(file: File): Promise<string> {
  const { storage, config } = getAppwriteServices();
  if (!storage || !config) {
    throw new Error('Cloud storage is not initialized.');
  }
  const created = await storage.createFile({
    bucketId: config.thumbnailsBucketId,
    fileId: ID.unique(),
    file,
  });
  return created.$id;
}
