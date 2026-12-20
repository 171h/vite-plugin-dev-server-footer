<script setup lang="ts">
import { computed, ref } from 'vue'
import FeatureGrid from './components/FeatureGrid.vue'
import HmrCounter from './components/HmrCounter.vue'
import { demoMessage, features, tips } from './demoContent'

const tipIndex = ref(0)
const currentTip = computed(() => tips[tipIndex.value] ?? tips[0] ?? '')

function nextTip(): void {
  tipIndex.value = (tipIndex.value + 1) % tips.length
}
</script>

<template>
  <main class="page">
    <header class="hero">
      <div class="hero-copy">
        <span class="eyebrow">vite-plugin-dev-server-footer</span>
        <h1>把插件的状态栏<br><em>放到底部看清楚。</em></h1>
        <p class="lead">
          这是一个最小 Vue 3 + Vite 演练场，用来观察终端底部固定状态栏：本地地址、HMR 连接、页面数量、更新次数和最近更新的源码文件。
        </p>
      </div>
      <div class="terminal-preview" aria-label="终端底部状态栏示意">
        <div class="terminal-dots">
          <span />
          <span />
          <span />
          <small>终端底部 · 实时</small>
        </div>
        <pre>  footer-playground 0.1.0 · 本地开发
  ➜ 本地地址:  http://127.0.0.1:5173/
  ➜ 热更新:    ● Vite HMR 已连接 · 1 个页面 · 3 次更新 · 最近 src/demoContent.ts
  ➜ 基本信息:  mode development · 编辑 src 下的文件，观察热更新次数与最近文件
  按 Ctrl+C 停止 · 保存源码后自动热更新</pre>
      </div>
    </header>

    <section class="workspace" aria-label="演练区域">
      <HmrCounter />
      <aside class="guide-card">
        <span class="eyebrow">观察指南</span>
        <h2>改一改，看看底部怎么变</h2>
        <p class="guide-message">
          {{ demoMessage }}
        </p>
        <ol class="steps">
          <li>在终端运行 <code>pnpm playground</code>，打开终端里显示的本地地址。</li>
          <li>编辑 <code>src/demoContent.ts</code> 或任意 <code>.vue</code> 文件并保存。</li>
          <li>回到终端：更新次数递增，最近文件会显示刚刚保存的源码。</li>
        </ol>
        <div class="tip-box">
          <span class="tip-label">小提示 {{ tipIndex + 1 }} / {{ tips.length }}</span>
          <p>{{ currentTip }}</p>
          <button class="button" type="button" @click="nextTip">
            换一条提示
          </button>
        </div>
      </aside>
    </section>

    <FeatureGrid :features="features" />

    <footer class="page-footer">
      <span>本地演示 · 非生产应用</span>
      <span>退出时按 <kbd>Ctrl</kbd> + <kbd>C</kbd> 观察状态栏清理</span>
    </footer>
  </main>
</template>
