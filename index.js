/**
 * @author: srinivasaimandi
 */

const path = require('path');
const express = require('express');
const userRoutes = require('./routes/users');
const loginRoutes = require('./routes/login');
const healthRoutes = require('./routes/health');
const testSupportRoutes = require('./routes/testSupport');
const { apiKeyAuth, isValidApiKey } = require('./middleware/auth');
const { resolveWorkspace, workspaceContext } = require('./middleware/workspace');
const swaggerUi = require('swagger-ui-express');
const swaggerSpec = require('./swagger');
const { ApolloServer, AuthenticationError, UserInputError } = require('apollo-server-express');
const { typeDefs, resolvers } = require('./graphql');

const app = express();
// Set PORT to run several copies side by side (e.g. in CI)
const PORT = Number(process.env.PORT) || 9899;

// Middleware: Parse JSON
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));
// Middleware: Set Content-Type header for all responses
app.use((req, res, next) => {
    // Don't set JSON content-type for Swagger UI or its assets
    if (req.path.startsWith('/api-docs')) {
        return next();
    }
    res.setHeader('Content-Type', 'application/json');
    next();
});

// Serve Swagger UI at /api-docs/
app.use('/api-docs/', swaggerUi.serve, swaggerUi.setup(swaggerSpec));

// Public routes
app.use('/api', healthRoutes);
app.use('/api', loginRoutes);

// --- GraphQL Setup ---
async function startApolloServer() {
    const server = new ApolloServer({ 
        typeDefs, 
        resolvers,
        introspection: true,
        // Same API key as the REST /api/users routes; get one from POST /api/login
        context: ({ req }) => {
            if (!isValidApiKey(req.header('x-api-key'))) {
                throw new AuthenticationError('Unauthorized: Invalid API Key');
            }
            // Same workspace rules as the REST API (x-workspace header, then the key's own)
            const { workspace, error } = resolveWorkspace(req);
            if (error) {
                throw new UserInputError(error);
            }
            return { workspace };
        }
    });
    await server.start();
    server.applyMiddleware({ app, path: '/graphql' });

    // Protected routes (apply apiKeyAuth only here)
    app.use('/api/users', apiKeyAuth, workspaceContext, userRoutes);
    app.use('/api/test', apiKeyAuth, workspaceContext, testSupportRoutes);

    // Unknown routes get a JSON 404 like the rest of the API
    app.use((req, res) => {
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