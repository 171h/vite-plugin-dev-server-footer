<script setup lang="ts">
import { computed, ref } from 'vue'

const count = ref(0)
const note = ref('')
const doubled = computed(() => count.value * 2)

function increment(): void {
  count.value += 1
}

function reset(): void {
  count.value = 0
}
</script>

<template>
  <article class="counter-card">
    <span class="eyebrow">交互测试</span>
    <h2>点一点，确认页面状态正常</h2>
    <p class="counter-value">
      {{ count }}
      <small>× 2 = {{ doubled }}</small>
    </p>
    <div class="counter-actions">
      <button class="button button-primary" type="button" @click="increment">
        加一
      </button>
      <button class="button" type="button" @click="reset">
        重置
      </button>
    </div>
    <label class="note-field">
      <span>临时备注</span>
      <input v-model="note" type="text" placeholder="输入几个字，刷新页面后会重置……">
    </label>
    <p v-if="note" class="note-echo">
      你写的是：{{ note }}
    </p>
    <p class="micro-tip">
      修改本组件的模板并保存，Vue 通常会保留当前的计数与备注。
    </p>
  </article>
</template>
