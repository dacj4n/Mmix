<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import WindowControls from '../components/WindowControls.vue';
import { useAuthStore } from '../stores/auth';

const auth = useAuthStore();
const router = useRouter();
const emit = defineEmits<{
  loggedIn: [];
}>();

const cookie = ref('');
const showCookie = ref(false);
let timer: number | undefined;

function finishLogin(): void {
  emit('loggedIn');
  void router.push('/');
}

function stopPolling(): void {
  if (timer !== undefined) {
    window.clearInterval(timer);
    timer = undefined;
  }
}

function startPolling(): void {
  stopPolling();
  timer = window.setInterval(async () => {
    if (!auth.qr) {
      return;
    }

    const status = await auth.pollQr();
    if (status === 'confirmed') {
      stopPolling();
      finishLogin();
    } else if (status === 'expired' || status === 'error') {
      stopPolling();
    }
  }, 2000);
}

async function refreshQr(): Promise<void> {
  await auth.createQr();
  if (auth.qr) {
    startPolling();
  }
}

async function loginWithCookie(): Promise<void> {
  await auth.loginWithCookie(cookie.value);
  if (auth.isLoggedIn) {
    finishLogin();
  }
}

onMounted(() => {
  void refreshQr();
});

onUnmounted(() => {
  stopPolling();
});
</script>

<template>
  <div class="login-page">
    <div class="window-drag-region"></div>
    <WindowControls class="login-window-controls" />

    <div class="login-brand">
      <div class="brand-mark">M</div>
      <div>
        <strong>MMIX</strong>
        <small>MUSIC CAST</small>
      </div>
    </div>

    <div class="login-panel">
      <section class="login-copy">
        <p class="eyebrow">M1 / NETEASE</p>
        <h1>接入你的<br /><span>网易云音乐。</span></h1>
        <p>登录后可以查看个人歌单、收藏和搜索歌曲，并把播放队列送到本机或小爱音箱。</p>
        <ul>
          <li><span>01</span> 扫码登录，或使用浏览器 Cookie</li>
          <li><span>02</span> Cookie 仅加密保存在本机</li>
          <li><span>03</span> 不保存密码，不绕过版权限制</li>
        </ul>
        <router-link class="back-local" to="/">← 返回本地播放器</router-link>
      </section>

      <section class="login-card">
        <div class="login-card-head">
          <div>
            <p class="eyebrow">SIGN IN</p>
            <h2>网易云登录</h2>
          </div>
          <span class="status-pill">
            <span class="status-dot" :class="{ online: auth.qrStatus === 'waiting' }"></span>
            {{ auth.qrStatus === 'confirmed' ? '已登录' : '等待登录' }}
          </span>
        </div>

        <div v-if="auth.qr" class="qr-wrap">
          <img :src="auth.qr.image" alt="网易云登录二维码" class="qr-image" />
          <p>{{ auth.qrMessage || '使用网易云音乐 App 扫码' }}</p>
        </div>
        <div v-else class="qr-empty">
          <span class="spinner"></span>
          <p>{{ auth.loading ? '正在创建二维码…' : '二维码暂不可用' }}</p>
        </div>

        <div class="login-actions">
          <button type="button" class="primary-button" :disabled="auth.loading" @click="refreshQr">
            刷新二维码
          </button>
          <button type="button" class="text-button" @click="showCookie = !showCookie">
            {{ showCookie ? '收起 Cookie 登录' : '使用 Cookie 登录' }}
          </button>
        </div>

        <div v-if="showCookie" class="cookie-box">
          <label for="cookie-input">浏览器 Cookie</label>
          <textarea
            id="cookie-input"
            v-model="cookie"
            rows="4"
            placeholder="粘贴包含 MUSIC_U 的 Cookie"
          />
          <button
            type="button"
            class="primary-button"
            :disabled="auth.loading || !cookie.trim()"
            @click="loginWithCookie"
          >
            使用 Cookie 登录
          </button>
        </div>

        <p v-if="auth.error" class="login-error">{{ auth.error }}</p>
      </section>
    </div>

    <footer class="login-footer">
      <span>MMIX / LOCAL FIRST</span>
      <span>WINDOWS x64</span>
    </footer>
  </div>
</template>

<style scoped>
.login-page {
  position: relative;
  display: flex;
  height: 100vh;
  flex-direction: column;
  overflow-y: auto;
  padding: 28px clamp(24px, 5vw, 72px) 24px;
  scrollbar-width: none;
}

.login-page::-webkit-scrollbar {
  width: 0;
  height: 0;
}

.window-drag-region {
  position: fixed;
  top: 0;
  right: 0;
  left: 0;
  z-index: 90;
  height: 38px;
  -webkit-app-region: drag;
}

.login-window-controls {
  position: fixed;
  top: 10px;
  right: 12px;
  z-index: 100;
}

.login-brand {
  display: flex;
  align-items: center;
  gap: 12px;
}

.brand-mark {
  display: grid;
  width: 42px;
  height: 42px;
  place-items: center;
  border: 1px solid rgba(34, 197, 94, 0.42);
  border-radius: 14px;
  background: linear-gradient(145deg, rgba(34, 197, 94, 0.2), rgba(20, 22, 24, 0.9));
  box-shadow: 0 0 28px rgba(34, 197, 94, 0.16);
  color: #d9ffe7;
  font-size: 20px;
  font-weight: 800;
}

.login-brand strong {
  display: block;
  letter-spacing: 0.14em;
  font-size: 15px;
}

.login-brand small {
  display: block;
  margin-top: 3px;
  color: #6f7890;
  font-size: 9px;
  letter-spacing: 0.2em;
}

.login-panel {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(360px, 460px);
  gap: clamp(32px, 6vw, 96px);
  align-items: center;
  width: 100%;
  max-width: 1240px;
  margin: auto;
  padding: 48px 0;
}

.eyebrow {
  margin: 0 0 10px;
  color: #7280a0;
  font-size: 10px;
  font-weight: 600;
  letter-spacing: 0.2em;
}

.login-copy h1 {
  margin: 0;
  font-size: clamp(42px, 6vw, 78px);
  font-weight: 650;
  letter-spacing: -0.06em;
  line-height: 0.98;
}

.login-copy h1 span {
  color: #8de8ad;
}

.login-copy > p {
  max-width: 520px;
  margin: 24px 0 0;
  color: #8e99b3;
  font-size: 14px;
  line-height: 1.75;
}

.login-copy ul {
  display: grid;
  gap: 12px;
  margin: 32px 0 0;
  padding: 0;
  list-style: none;
}

.login-copy li {
  display: flex;
  gap: 12px;
  color: #6f7a92;
  font-size: 12px;
}

.login-copy li span {
  color: #6bdc91;
  font-family: 'Cascadia Code', 'Consolas', monospace;
  font-size: 10px;
}

.back-local {
  display: inline-block;
  margin-top: 26px;
  color: #8b919c;
  font-size: 12px;
  transition: color 150ms ease;
}

.back-local:hover {
  color: #d9ffe7;
}

.login-card {
  padding: 28px;
  border: 1px solid rgba(255, 255, 255, 0.075);
  border-radius: 20px;
  background:
    linear-gradient(145deg, rgba(27, 29, 31, 0.96), rgba(12, 13, 14, 0.95)),
    radial-gradient(circle at 80% 0%, rgba(34, 197, 94, 0.13), transparent 20rem);
  box-shadow: 0 26px 80px rgba(0, 0, 0, 0.38);
}

.login-card-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 20px;
}

.login-card h2 {
  margin: 0;
  font-size: 22px;
  font-weight: 600;
  letter-spacing: -0.03em;
}

.status-pill {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  padding: 6px 10px;
  border: 1px solid rgba(255, 255, 255, 0.08);
  border-radius: 999px;
  color: #77829a;
  font-size: 9px;
  letter-spacing: 0.08em;
}

.status-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: #59637a;
}

.status-dot.online {
  background: #46d69a;
  box-shadow: 0 0 10px rgba(70, 214, 154, 0.6);
}

.qr-wrap,
.qr-empty {
  display: grid;
  place-items: center;
  gap: 14px;
  min-height: 300px;
  padding: 20px;
  border: 1px solid rgba(255, 255, 255, 0.07);
  border-radius: 18px;
  background: rgba(255, 255, 255, 0.02);
}

.qr-image {
  width: min(260px, 100%);
  border-radius: 16px;
  background: white;
  box-shadow: 0 18px 45px rgba(0, 0, 0, 0.28);
}

.qr-wrap p,
.qr-empty p {
  margin: 0;
  color: #7a859c;
  font-size: 11px;
}

.spinner {
  width: 28px;
  height: 28px;
  border: 2px solid rgba(34, 197, 94, 0.16);
  border-top-color: #22c55e;
  border-radius: 50%;
  animation: spin 0.9s linear infinite;
}

.login-actions {
  display: flex;
  align-items: center;
  gap: 14px;
  margin-top: 18px;
}

.primary-button {
  padding: 10px 16px;
  border: 0;
  border-radius: 9px;
  background: var(--accent);
  color: #07130b;
  font-size: 11px;
  font-weight: 600;
  cursor: pointer;
}

.primary-button:disabled {
  cursor: not-allowed;
  opacity: 0.45;
}

.text-button {
  padding: 6px 0;
  border: 0;
  background: transparent;
  color: #7f8aa1;
  font-size: 10px;
  cursor: pointer;
}

.text-button:hover {
  color: #b6c1e3;
}

.cookie-box {
  display: grid;
  gap: 9px;
  margin-top: 18px;
  padding-top: 18px;
  border-top: 1px solid rgba(255, 255, 255, 0.06);
}

.cookie-box label {
  color: #6e7990;
  font-size: 10px;
}

.cookie-box textarea {
  width: 100%;
  padding: 10px;
  border: 1px solid rgba(255, 255, 255, 0.1);
  border-radius: 10px;
  background: rgba(0, 0, 0, 0.22);
  color: #cbd3e5;
  font-family: 'Cascadia Code', 'Consolas', monospace;
  font-size: 10px;
  resize: vertical;
}

.login-error {
  margin: 16px 0 0;
  color: #ff9c8c;
  font-size: 11px;
  line-height: 1.6;
}

.login-footer {
  display: flex;
  justify-content: space-between;
  color: #4f586d;
  font-family: 'Cascadia Code', 'Consolas', monospace;
  font-size: 9px;
  letter-spacing: 0.14em;
}

@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}

@media (max-width: 900px) {
  .login-panel {
    grid-template-columns: 1fr;
  }

  .login-copy h1 {
    font-size: 48px;
  }
}
</style>
