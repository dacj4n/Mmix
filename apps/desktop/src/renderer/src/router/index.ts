import { createRouter, createWebHashHistory } from 'vue-router';
import DeviceView from '../views/DeviceView.vue';
import FavoritesView from '../views/FavoritesView.vue';
import HomeView from '../views/HomeView.vue';
import LocalMusicView from '../views/LocalMusicView.vue';
import LoginView from '../views/LoginView.vue';
import PlaylistView from '../views/PlaylistView.vue';
import SearchView from '../views/SearchView.vue';
import SettingsView from '../views/SettingsView.vue';

export const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    {
      path: '/',
      name: 'home',
      component: HomeView,
    },
    {
      path: '/search',
      name: 'search',
      component: SearchView,
    },
    {
      path: '/playlists/:id',
      name: 'playlist',
      component: PlaylistView,
    },
    {
      path: '/local-music',
      name: 'local-music',
      component: LocalMusicView,
    },
    {
      path: '/devices',
      name: 'devices',
      component: DeviceView,
    },
    {
      path: '/favorites',
      name: 'favorites',
      component: FavoritesView,
    },
    {
      path: '/login',
      name: 'login',
      component: LoginView,
    },
    {
      path: '/settings',
      name: 'settings',
      component: SettingsView,
    },
  ],
});
