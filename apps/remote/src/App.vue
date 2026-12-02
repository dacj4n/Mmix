<script setup lang="ts">
const features = ['播放 / 暂停', '上一首 / 下一首', '进度与音量', '本机 / 音箱'];
</script>

<template>
  <div class="remote-shell">
    <header class="remote-header">
      <div>
        <p class="eyebrow">Mmix / REMOTE</p>
        <h1>手机遥控</h1>
      </div>
      <span class="status-pill">
        <span class="status-dot" />
        M4
      </span>
    </header>

    <main class="remote-main">
      <section class="hero">
        <div class="hero-glow" />
        <span class="hero-kicker">PAIRING COMING SOON</span>
        <h2>把手机变成<br /><span>音箱遥控器。</span></h2>
        <p>
          配对码、受限 token 与局域网控制将在 M4 接入。 当前页面是 PWA
          骨架，用于确认手机端布局与构建链路。
        </p>
      </section>

      <section class="features">
        <p class="section-label">PLANNED CONTROLS</p>
        <ul>
          <li v-for="feature in features" :key="feature">
            <span />
            {{ feature }}
          </li>
        </ul>
      </section>

      <section class="pair-card">
        <div class="pair-head">
          <span>PAIRING CODE</span>
          <span class="live-label">NOT ACTIVE</span>
        </div>
        <div class="pair-code">
          <span>·</span><span>·</span><span>·</span><span>·</span><span>·</span><span>·</span>
        </div>
        <p>请在桌面端打开“遥控”，生成 6 位配对码。</p>
      </section>
    </main>

    <footer class="remote-footer">
      <span>Mmix</span>
      <span>LAN ONLY · M0 SKELETON</span>
    </footer>
  </div>
</template>
