// Local development only: fakes a signed-in team user and forwards /api to func start.
const user = { userId: 'local-team-user', userDetails: 'Local team', userRoles: ['authenticated'] };
const loggedIn = (req) => Boolean(req.headers.cookie?.includes('auth=local'));

export default {
  plugins: [{
    name: 'local-auth',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (req.url === '/.auth/me') {
          res.setHeader('Content-Type', 'application/json');
          return res.end(JSON.stringify({ clientPrincipal: loggedIn(req) ? user : null }));
        }
        if (req.url.startsWith('/.auth/logout')) {
          res.writeHead(302, { Location: '/', 'Set-Cookie': 'auth=local; Max-Age=0; Path=/' });
          return res.end();
        }
        next();
      });
    },
  }],
  server: {
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:7071',
        changeOrigin: true,
        configure(proxy) {
          proxy.on('proxyReq', (proxyReq, req) => {
            proxyReq.removeHeader('x-ms-client-principal');
            if (loggedIn(req)) {
              proxyReq.setHeader('x-ms-client-principal', Buffer.from(JSON.stringify(user)).toString('base64'));
            }
          });
        },
      },
    },
  },
};
