import { defineConfig } from '@hey-api/openapi-ts';

// 只產生型別；API 呼叫由各功能的 *-api.ts 手寫
export default defineConfig({
  input: '__OPENAPI_URL__',
  output: { path: 'src/app/core/api', entryFile: false },
  plugins: ['@hey-api/typescript'],
});
