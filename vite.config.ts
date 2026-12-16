// Sanitize environment __dirname if set to relative path by runner
if (typeof (globalThis as any).__dirname === 'string' && (!(globalThis as any).__dirname.startsWith('/') && !(globalThis as any).__dirname.startsWith('file:'))) {
  (globalThis as any).__dirname = process.cwd();
}

import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from "path";
import { fileURLToPath } from 'url';
import { VitePWA } from 'vite-plugin-pwa';
import nodemailer from 'nodemailer';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Custom Vite plugin to handle /api/send-otp in local dev
const apiMockPlugin = () => ({
  name: 'api-mock-plugin',
  configureServer(server: any) {
    server.middlewares.use(async (req: any, res: any, next: any) => {
      if (req.url === '/api/send-otp' && req.method === 'POST') {
        let body = '';
        req.on('data', (chunk: any) => {
          body += chunk.toString();
        });
        req.on('end', async () => {
          try {
            const { otp, to_email } = JSON.parse(body);
            if (!otp || !to_email) {
              res.statusCode = 400;
              return res.end(JSON.stringify({ error: 'Missing otp or to_email' }));
            }

            const smtpPass = process.env.SMTP_PASS || process.env.GMAIL_PASS || '';
            const transporter = nodemailer.createTransport({
              service: 'gmail',
              auth: {
                user: process.env.SMTP_USER || 'admitwise2@gmail.com',
                pass: smtpPass
              }
            });

            await transporter.sendMail({
              from: '"Scholars Resort Admin" <admitwise2@gmail.com>',
              to: to_email,
              subject: 'Admin Login OTP',
              html: `<div style="font-family: sans-serif; padding: 20px;">
                      <h2>Scholars Resort Admin</h2>
                      <p>Your Master Admin Login Code is:</p>
                      <h1 style="color: #4F46E5; letter-spacing: 5px;">${otp}</h1>
                      <p>Do not share this code with anyone.</p>
                    </div>`
            });
            
            res.setHeader('Content-Type', 'application/json');
            res.statusCode = 200;
            res.end(JSON.stringify({ success: true }));
          } catch (e) {
            console.error(e);
            res.statusCode = 500;
            res.end(JSON.stringify({ error: 'Failed to send OTP' }));
          }
        });
        return;
      }
      if (req.url === '/api/guardian-report' && req.method === 'POST') {
        let body = '';
        req.on('data', (chunk: any) => body += chunk.toString());
        req.on('end', async () => {
          try {
            const { guardianEmail, guardianName, studentName, totalExams, avgScore, streak } = JSON.parse(body);
            const smtpPass = process.env.SMTP_PASS || process.env.GMAIL_PASS || '';
            const transporter = nodemailer.createTransport({
              service: 'gmail',
              auth: { user: process.env.SMTP_USER || 'admitwise2@gmail.com', pass: smtpPass }
            });
            await transporter.sendMail({
              from: '"Scholars Resort" <admitwise2@gmail.com>',
              to: guardianEmail,
              subject: `Weekly Progress Report: ${studentName}`,
              html: `<h2>Weekly Progress Report for ${studentName}</h2>
                     <p>Dear ${guardianName || 'Guardian'},</p>
                     <ul>
                       <li><strong>Exams Completed:</strong> ${totalExams}</li>
                       <li><strong>Average Score:</strong> ${avgScore}%</li>
                       <li><strong>Current Streak:</strong> ${streak} days</li>
                     </ul>`
            });
            res.setHeader('Content-Type', 'application/json');
            res.statusCode = 200;
            res.end(JSON.stringify({ success: true }));
          } catch (e: any) {
            console.error(e);
            res.statusCode = 500;
            res.end(JSON.stringify({ error: e.message }));
          }
        });
        return;
      }

      if (req.url === '/api/payment-notification' && req.method === 'POST') {
        let body = '';
        req.on('data', (chunk: any) => body += chunk.toString());
        req.on('end', async () => {
          try {
            const { userId, amount, proofUrl, planId } = JSON.parse(body);
            const smtpPass = process.env.SMTP_PASS || process.env.GMAIL_PASS || '';
            const transporter = nodemailer.createTransport({
              service: 'gmail',
              auth: { user: process.env.SMTP_USER || 'admitwise2@gmail.com', pass: smtpPass }
            });
            await transporter.sendMail({
              from: '"Scholars Resort System" <admitwise2@gmail.com>',
              to: 'admitwise2@gmail.com', // send to admin
              subject: `New Manual Payment Upload`,
              html: `<p>New payment proof uploaded by User: ${userId}</p>
                     <p>Amount: ₦${amount}</p>
                     <p>Plan: ${planId}</p>
                     <a href="${proofUrl}">View Receipt</a>`
            });
            res.setHeader('Content-Type', 'application/json');
            res.statusCode = 200;
            res.end(JSON.stringify({ success: true }));
          } catch (e: any) {
            console.error(e);
            res.statusCode = 500;
            res.end(JSON.stringify({ error: e.message }));
          }
        });
        return;
      }

      next();
    });
  }
});

// https://vite.dev/config/
export default defineConfig(() => {
  return {
    define: {
      'import.meta.env.VITE_SUPABASE_URL': JSON.stringify(process.env.VITE_SUPABASE_URL || 'https://syoodykedvqaoeplmamd.supabase.co'),
      'import.meta.env.VITE_SUPABASE_ANON_KEY': JSON.stringify(process.env.VITE_SUPABASE_ANON_KEY || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InN5b29keWtlZHZxYW9lcGxtYW1kIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODUzNjEyMTIsImV4cCI6MjEwMDkzNzIxMn0.GV7jgq04Qha6W1JENvc-ntVt9zSOLDx7vTaTxZlOTq4')
    },
    plugins: [
      apiMockPlugin(),
      react(),
      VitePWA({
        registerType: 'autoUpdate',
        devOptions: {
          enabled: true,
          type: 'module',
        },
        includeAssets: [
          'favicon.svg',
          'icon-192.png',
          'icon-512.png',
          'icon-maskable-512.png',
          'apple-touch-icon.png',
          'robots.txt',
        ],
        manifest: {
          id: '/',
          name: 'Scholars Resort — JAMB/UTME CBT & Study App',
          short_name: 'Scholars CBT',
          description: 'Authentic JAMB UTME CBT simulator, offline question bank, and targeted practice app.',
          theme_color: '#0363C9',
          background_color: '#07193D',
          display: 'standalone',
          orientation: 'portrait-primary',
          start_url: '/?source=pwa',
          scope: '/',
          icons: [
            {
              src: '/icon-192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/icon-512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/icon-maskable-512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        workbox: {
          cleanupOutdatedCaches: true,
          clientsClaim: true,
          skipWaiting: true,
          navigateFallbackDenylist: [/^\/api\//],
          globPatterns: ['**/*.{js,css,html,ico,png,svg,json}'],
          maximumFileSizeToCacheInBytes: 6000000,
          runtimeCaching: [
            {
              urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'google-fonts-cache',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365 // <== 365 days
                },
                cacheableResponse: {
                  statuses: [0, 200]
                }
              }
            },
            {
              urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'gstatic-fonts-cache',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365 // <== 365 days
                },
                cacheableResponse: {
                  statuses: [0, 200]
                },
              }
            }
          ]
        }
      })
    ],
    build: {
      chunkSizeWarningLimit: 3000,
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (id.includes('diagnosticsTracker') || id.includes('errorTracker') || id.includes('errorDiagStorage')) {
              return 'diagnostics-service';
            }
            if (id.includes('node_modules')) {
              if (id.includes('react') || id.includes('react-dom') || id.includes('react-router-dom')) {
                return 'vendor-react';
              }
              if (id.includes('lucide-react') || id.includes('framer-motion') || id.includes('sonner')) {
                return 'vendor-ui';
              }
              if (id.includes('pdfjs-dist')) {
                return 'vendor-pdfjs';
              }
              if (id.includes('katex')) {
                return 'vendor-katex';
              }
              if (id.includes('jspdf') || id.includes('html2canvas')) {
                return 'vendor-export';
              }
              if (id.includes('recharts') || id.includes('d3-')) {
                return 'vendor-charts';
              }
              if (id.includes('mermaid') || id.includes('cytoscape') || id.includes('dagre')) {
                return 'vendor-diagrams';
              }
            }
          }
        }
      }
    },
    resolve: {
      alias: {
        "@": path.resolve(__dirname, "./src"),
      },
    },
    server: {
      host: '0.0.0.0',
      port: 3000,
      allowedHosts: true,
      hmr: process.env.DISABLE_HMR === 'true' ? false : undefined,
    },
  };
});
