import { createRouter, createWebHashHistory } from 'vue-router';
import DeviceView from '../views/DeviceView.vue';
import FavoritesView from '../views/FavoritesView.vue';
import HomeView from '../views/HomeView.vue';
import LoginView from '../views/LoginView.vue';
import PlaylistView from '../views/PlaylistView.vue';
import SearchView from '../views/SearchView.vue';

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
  ],
});
