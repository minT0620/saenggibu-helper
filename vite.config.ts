import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  // 어떤 경로(예: GitHub Pages 하위 폴더)에 올려도 동작하도록 상대 경로 사용
  base: './',
  plugins: [react()],
  build: {
    outDir: 'dist'
  }
})
