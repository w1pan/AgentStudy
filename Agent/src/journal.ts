import { createApp } from 'vue'
import { createPinia } from 'pinia'
import App from './App.vue'

export function createJournal() {
  return createApp(App).use(createPinia())
}
