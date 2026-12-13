import { defineConfig } from 'vitest/config'

export default defineConfig(({ command }) => ({
  // 빌드한 파일은 GitHub Pages의 하위 경로에 올라가므로 상대 경로로 찾게 한다
  base: command === 'build' ? './' : '/',
  test: {
    environment: 'jsdom',
    setupFiles: ['src/testSetup.ts'],
    include: ['src/**/*.test.ts'],
  },
}))
