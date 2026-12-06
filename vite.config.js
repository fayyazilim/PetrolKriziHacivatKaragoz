import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function copyDirRecursive(srcDir, destDir) {
  if (!fs.existsSync(srcDir)) return;
  fs.mkdirSync(destDir, { recursive: true });
  for (const entry of fs.readdirSync(srcDir, { withFileTypes: true })) {
    const srcPath = path.join(srcDir, entry.name);
    const destPath = path.join(destDir, entry.name);
    if (entry.isDirectory()) {
      copyDirRecursive(srcPath, destPath);
    } else {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

/**
 * Vite yapılandırması.
 * - Güvenlik gereği .env ve sunucu-tarafı script dosyalarına HTTP erişimini engeller.
 * - Build sırasında tüm çalışma zamanı varlıklarını (data, assets, başlatıcılar) dist/ içine kopyalar.
 */
export default defineConfig({
  base: './',
  server: {
    port: 5173,
    strictPort: false,
    fs: {
      deny: ['.env', '.env.*', 'scripts/**', 'tests/**'],
    },
  },
  plugins: [
    {
      name: 'block-sensitive-files',
      configureServer(server) {
        server.middlewares.use((req, res, next) => {
          const url = (req.url || '').split('?')[0];
          if (
            url === '/.env' ||
            url.startsWith('/.env.') ||
            url.startsWith('/scripts/') ||
            url.startsWith('/tests/')
          ) {
            res.statusCode = 403;
            res.end('Forbidden');
            return;
          }
          next();
        });
      },
    },
    {
      name: 'copy-portable-runtime-assets',
      closeBundle() {
        const distDir = path.resolve(__dirname, 'dist');

        // Çalışma zamanı JSON dosyaları
        const dataFiles = ['scenes.json', 'audio-manifest.json', 'sources.json'];
        const distDataDir = path.join(distDir, 'data');
        fs.mkdirSync(distDataDir, { recursive: true });
        for (const fileName of dataFiles) {
          const srcFile = path.join(__dirname, 'data', fileName);
          if (fs.existsSync(srcFile)) {
            fs.copyFileSync(srcFile, path.join(distDataDir, fileName));
          }
        }

        // Dinamik yüklenen görsel, ses ve müzik klasörleri
        const assetDirs = [
          'backgrounds',
          'characters',
          'illustrations',
          'voices',
          'music',
          'effects',
        ];
        for (const dirName of assetDirs) {
          copyDirRecursive(
            path.join(__dirname, 'assets', dirName),
            path.join(distDir, 'assets', dirName),
          );
        }

        // Taşınabilir başlatıcı betikleri
        const portableDir = path.join(__dirname, 'scripts', 'portable');
        if (fs.existsSync(portableDir)) {
          for (const fileName of fs.readdirSync(portableDir)) {
            const srcFile = path.join(portableDir, fileName);
            if (fs.statSync(srcFile).isFile()) {
              fs.copyFileSync(srcFile, path.join(distDir, fileName));
            }
          }
        }
      },
    },
  ],
});
