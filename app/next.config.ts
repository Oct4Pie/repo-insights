import type { NextConfig } from 'next';
import { fileURLToPath } from 'node:url';
const config: NextConfig = { output: 'standalone', devIndicators: false, turbopack: { root: fileURLToPath(new URL('.', import.meta.url)) } };
export default config;
