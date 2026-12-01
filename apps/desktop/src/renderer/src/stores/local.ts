import { defineStore } from 'pinia';
import {
  addLocalFolder,
  getLocalScanStatus,
  listLocalFolders,
  listLocalPlaylists,
  listLocalTracks,
  removeLocalFolder,
  scanLocalFolders,
  type LocalFolder,
  type LocalPlaylist,
  type LocalScanStatus,
  type LocalTrack,
} from '../services/api';

type LocalState = {
  folders: LocalFolder[];
  tracks: LocalTrack[];
  playlists: LocalPlaylist[];
  status: LocalScanStatus | null;
  query: string;
  loading: boolean;
  scanning: boolean;
  error: string | null;
};

export const useLocalStore = defineStore('local', {
  state: (): LocalState => ({
    folders: [],
    tracks: [],
    playlists: [],
    status: null,
    query: '',
    loading: false,
    scanning: false,
    error: null,
  }),

  actions: {
    async bootstrap(): Promise<void> {
      this.loading = true;
      this.error = null;
      try {
        const [folders, tracks, playlists, status] = await Promise.all([
          listLocalFolders(),
          listLocalTracks(),
          listLocalPlaylists(),
          getLocalScanStatus(),
        ]);
        this.folders = folders.folders;
        this.tracks = tracks.tracks;
        this.playlists = playlists.playlists;
        this.status = status;
      } catch (error) {
        this.error = error instanceof Error ? error.message : String(error);
      } finally {
        this.loading = false;
      }
    },

    async addFolder(): Promise<void> {
      const path = await window.mmix.pickLocalFolder();
      if (!path) {
        return;
      }
      try {
        await addLocalFolder(path);
        await this.bootstrap();
      } catch (error) {
        this.error = error instanceof Error ? error.message : String(error);
      }
    },

    async removeFolder(id: string): Promise<void> {
      try {
        await removeLocalFolder(id);
        await this.bootstrap();
      } catch (error) {
        this.error = error instanceof Error ? error.message : String(error);
      }
    },

    async scan(): Promise<void> {
      this.scanning = true;
      this.error = null;
      try {
        this.status = await scanLocalFolders();
        await this.bootstrap();
      } catch (error) {
        this.error = error instanceof Error ? error.message : String(error);
      } finally {
        this.scanning = false;
      }
    },

    async refreshStatus(): Promise<void> {
      try {
        this.status = await getLocalScanStatus();
      } catch {
        /* keep previous status */
      }
    },

    async search(): Promise<void> {
      try {
        const result = await listLocalTracks(this.query);
        this.tracks = result.tracks;
      } catch (error) {
        this.error = error instanceof Error ? error.message : String(error);
      }
    },
  },
});
