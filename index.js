/**
 * @author: srinivasaimandi
 */

const path = require('path');
const express = require('express');
const userRoutes = require('./routes/users');
const loginRoutes = require('./routes/login');
const healthRoutes = require('./routes/health');
const testSupportRoutes = require('./routes/testSupport');
const optionsRoutes = require('./routes/options');
const accountRoutes = require('./routes/account');
const mailRoutes = require('./routes/mail');
const { router: playgroundRoutes } = require('./routes/playground');
const { apiKeyAuth, requireWriteAccess, checkApiKey, apiKeyOf } = require('./middleware/auth');
const { statusPage } = require('./utils/pages');
const { resolveWorkspace, workspaceContext } = require('./middleware/workspace');
const { timing } = require('./middleware/timing');
const swaggerUi = require('swagger-ui-express');
const swaggerSpec = require('./swagger');
const { ApolloServer, AuthenticationError, UserInputError } = require('apollo-server-express');
const { typeDefs, resolvers } = require('./graphql');

const app = express();
// Set PORT to run several copies side by side (e.g. in CI)
const PORT = Number(process.env.PORT) || 9899;

// Middleware: Parse JSON. Avatars arrive as data URLs inside the JSON (up to 200 KB of
// image, about 270 KB as base64), so allow more than the default 100 KB.
app.use(express.json({ limit: '1mb' }));
app.use(express.static(path.join(__dirname, 'public')));
// Shareable page URLs: /users is the list, /users/:id one user's details
app.get('/users', (req, res) => {
    const query = req.originalUrl.slice(req.path.length);
    res.redirect(`/usersPage.html${query}`);
});
app.get('/users/:id', (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'userDetail.html'));
});
// The fake email inbox (password reset links, sign-in codes)
app.get('/mail', (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'mail.html'));
});
// Playground pages that need the server: Basic Auth, redirects, status codes.
// The rest of the playground is static, in public/playground/.
app.use('/playground', playgroundRoutes);
// Middleware: Set Content-Type header for all responses
app.use((req, res, next) => {
    // Don't set JSON content-type for Swagger UI or its assets
    if (req.path.startsWith('/api-docs')) {
        return next();
    }
    res.setHeader('Content-Type', 'application/json');
    next();
});

// Deliberately slow or failing responses (x-delay / ?delay=, x-chaos / ?chaos=, or the
// workspace's saved settings) for every API call, REST and GraphQL; not for pages or files
app.use(['/api', '/graphql'], timing);

// Serve Swagger UI at /api-docs/
app.use('/api-docs/', swaggerUi.serve, swaggerUi.setup(swaggerSpec));

// Public routes
app.use('/api', healthRoutes);
app.use('/api', loginRoutes);
app.use('/api', accountRoutes);
app.use('/api', mailRoutes);
app.use('/api', optionsRoutes);

// --- GraphQL Setup ---
async function startApolloServer() {
    const server = new ApolloServer({ 
        typeDefs, 
        resolvers,
        introspection: true,
        // Same API key (or session cookie) as the REST /api/users routes; get one from POST /api/login
        context: ({ req }) => {
            const { session, error: authError } = checkApiKey(apiKeyOf(req));
            if (authError) {
                throw new AuthenticationError(authError.message);
            }
            // Same workspace rules as the REST API (x-workspace header, then the key's own)
            const { workspace, error } = resolveWorkspace(req);
            if (error) {
                throw new UserInputError(error);
            }
            // Viewers may query but not mutate
            return { workspace, canWrite: session.access === 'admin' };
        }
    });
    await server.start();
    // Same body size limit as the REST API, so avatars fit
    server.applyMiddleware({ app, path: '/graphql', bodyParserConfig: { limit: '1mb' } });

    // Protected routes (apply apiKeyAuth only here). Viewers can only read users.
    app.use('/api/users', apiKeyAuth, workspaceContext, requireWriteAccess, userRoutes);
    app.use('/api/test', apiKeyAuth, workspaceContext, testSupportRoutes);

    // Unknown routes get a JSON 404 like the rest of the API, except pages a
    // browser asks for (outside /api), which get an HTML 404 page
    app.use((req, res) => {
        const isApi = /^\/(api|graphql)(\/|$)/.test(req.path);
        if (!isApi && req.method === 'GET' && req.accepts(['json', 'html']) === 'html') {
            return res.status(404).type('html').send(statusPage(404, "There's nothing at this address. Check the link, or start again from the sign-in page."));
        }
        res.status(404).json({ message: `Route ${req.method} ${req.path} not found` });
    });

    // Return errors (e.g. malformed JSON bodies) as JSON instead of Express's HTML page
    app.use((err, req, res, next) => {
        const status = err.status || err.statusCode || 500;
        const message = err.expose ? err.message : 'Internal server error';
        res.status(status).json({ message });
    });

    app.listen(PORT, () => {
        console.log(`Server is running on http://localhost:${PORT}`);
    });
}
startApolloServer();