import { defineConfig } from 'vite';
import fs from 'node:fs';
import path from 'node:path';

export default defineConfig({
  server: {
    port: 5176,
    strictPort: true,
    configureServer(server) {
      // SPA fallback: serve index.html for all client-side routes
      // Position 'first' ensures this runs BEFORE the proxy,
      // so /auth/login is served by the SPA, not forwarded to backend
      server.middlewares.use(
        (req, res, next) => {
          const url = req.url as string;

          // Explicitly serve index.html for /auth/login routes (SignInPage)
          if (url.startsWith('/.auth/login')) {
            res.statusCode = 200;
            res.setHeader('Content-Type', 'text/html');
            res.end(fs.createReadStream(path.resolve(__dirname, 'index.html')));
            return;
          }

          // Let API routes go to the proxy
          if (url.startsWith('/api')) {
            return next();
          }

          // Let /auth/me and /auth/logout go to the proxy bypass
          // (they send their own JSON/redirect responses)
          if (url === '/.auth/me' || url.startsWith('/.auth/logout')) {
            return next();
          }

          // Let static asset requests pass through to Vite's static file serving
          if (/\.(css|js|png|jpg|jpeg|svg|ico|webp|woff|woff2|json)$/i.test(url)) {
            return next();
          }

          // Serve index.html for all other SPA routes (/admin/media, /ai/assistant, etc.)
          res.statusCode = 200;
          res.setHeader('Content-Type', 'text/html');
          res.end(fs.createReadStream(path.resolve(__dirname, 'index.html')));
        },
        { position: 'first' }
      );
    },
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:7071',
        changeOrigin: true,
        configure(proxy) {
          proxy.on('proxyReq', (proxyReq, req) => {
            const isSignedIn = req.headers.cookie?.includes('auth=local-admin');
            if (!isSignedIn) {
              proxyReq.removeHeader('x-ms-client-principal');
              return;
            }
            const principal = Buffer.from(JSON.stringify({
              userId: 'local-admin-user',
              userDetails: 'Local Administrator',
              userRoles: ['authenticated', 'Administrator'],
            })).toString('base64');
            proxyReq.setHeader('x-ms-client-principal', principal);
          });
        },
      },
      '/.auth': {
        target: 'http://127.0.0.1:7071',
        changeOrigin: true,
        bypass(req, res, options) {
          if (req.url === '/.auth/me') {
            const isAuthenticated = req.headers.cookie?.includes('auth=local-admin');
            if (isAuthenticated) {
              const principal = {
                clientPrincipal: {
                  userId: 'local-admin-user',
                  userDetails: 'Local Administrator',
                  userRoles: ['authenticated', 'Administrator'],
                },
              };
              res.writeHead(200, { 'Content-Type': 'application/json' });
              res.end(JSON.stringify(principal));
            } else {
              res.writeHead(200, { 'Content-Type': 'application/json' });
              res.end(JSON.stringify({ clientPrincipal: null }));
            }
            return true;
          } else if (req.url.startsWith('/.auth/logout')) {
            const url = new URL(req.url, 'http://localhost:5176');
            const redirectUri = url.searchParams.get('post_logout_redirect_uri') || '/';
            res.writeHead(302, { 
              Location: redirectUri,
              'Set-Cookie': 'auth=local-admin; Max-Age=0; Path=/'
            });
            res.end();
            return true;
          } else if (req.url.startsWith('/.auth/login')) {
            // Let the SPA handle login routes (renders SignInPage)
            return true;
          }
          return false;
        },
      },
    },
  },
});
