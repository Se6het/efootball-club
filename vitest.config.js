import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    coverage: {
      provider: 'v8',
      reporter: ['text', 'html'],
      include: [
        'src/schedule.js',
        'src/standings.js',
        'src/leaders.js',
        'src/store.js',
        'src/awards.js',
        'src/news.js',
        'src/newsRecords.js',
        'src/newsStory.js',
        'src/odds.js',
        'src/preview.js',
        'src/coaches.js',
        'src/views/news.js',
        'src/views/archive.js',
      ],
      thresholds: {
        lines: 80,
        functions: 80,
        branches: 80,
        statements: 80,
      },
    },
  },
});
