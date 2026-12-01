import { defineStore } from 'pinia';
import {
  getFavorites,
  getPlaylist,
  getPlaylistTracks,
  getPlaylists,
  searchTracks,
  type Playlist,
  type Track,
} from '../services/api';

type LibraryState = {
  playlists: Playlist[];
  currentPlaylist: Playlist | null;
  playlistTracks: Track[];
  favorites: Track[];
  searchResults: Track[];
  searchQuery: string;
  loading: boolean;
  error: string | null;
};

export const useLibraryStore = defineStore('library', {
  state: (): LibraryState => ({
    playlists: [],
    currentPlaylist: null,
    playlistTracks: [],
    favorites: [],
    searchResults: [],
    searchQuery: '',
    loading: false,
    error: null,
  }),

  actions: {
    async loadPlaylists(): Promise<void> {
      this.loading = true;
      this.error = null;

      try {
        this.playlists = await getPlaylists();
      } catch (error) {
        this.error = error instanceof Error ? error.message : String(error);
      } finally {
        this.loading = false;
      }
    },

    async loadPlaylist(id: string): Promise<void> {
      this.loading = true;
      this.error = null;

      try {
        const [playlist, tracks] = await Promise.all([
          getPlaylist(id),
          getPlaylistTracks(id, 0, 500),
        ]);
        this.currentPlaylist = playlist;
        this.playlistTracks = tracks.items;
      } catch (error) {
        this.error = error instanceof Error ? error.message : String(error);
      } finally {
        this.loading = false;
      }
    },

    async loadFavorites(): Promise<void> {
      this.loading = true;
      this.error = null;

      try {
        const page = await getFavorites(0, 500);
        this.favorites = page.items;
      } catch (error) {
        this.error = error instanceof Error ? error.message : String(error);
      } finally {
        this.loading = false;
      }
    },

    async search(query: string): Promise<void> {
      const normalized = query.trim();
      this.searchQuery = normalized;
      if (!normalized) {
        this.searchResults = [];
        return;
      }

      this.loading = true;
      this.error = null;

      try {
        const page = await searchTracks(normalized);
        this.searchResults = page.items;
      } catch (error) {
        this.error = error instanceof Error ? error.message : String(error);
      } finally {
        this.loading = false;
      }
    },
  },
});
