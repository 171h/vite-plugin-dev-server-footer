<script setup lang="ts">
import type { FeatureCard } from '../demoContent'

defineProps<{
  features: FeatureCard[]
}>()
</script>

<template>
  <section aria-labelledby="features-title">
    <span class="eyebrow">能力清单</span>
    <h2 id="features-title" class="section-title">
      这个状态栏能做什么
    </h2>
    <ul class="feature-grid">
      <li v-for="feature in features" :key="feature.title" class="feature-card">
        <span class="feature-badge">{{ feature.badge }}</span>
        <h3>{{ feature.title }}</h3>
        <p>{{ feature.description }}</p>
      </li>
    </ul>
  </section>
</template>
