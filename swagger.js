/**
 * @author: srinivasaimandi
 */

const swaggerJSDoc = require("swagger-jsdoc");

const options = {
  definition: {
    openapi: "3.0.0",
    info: {
      title: "Users App API",
      version: "1.0.0",
      description:
        "API documentation for the Users App API. Get an API key from POST /login and click Authorize. " +
        "The same x-api-key header is required for GraphQL at /graphql. Login keys expire after 24 hours. " +
        "Passwords are never returned in responses. " +
        "Each login key works on its own workspace (a private copy of the users); send an x-workspace " +
        "header to choose one by name. To use a workspace in \"Try it out\", click Authorize and fill in Workspace.",
    },
    servers: [
      {
        // Relative: "Try it out" calls whichever server is showing these docs
        url: "/api",
        description: "This server",
      },
      {
        url: "http://localhost:9899/api",
      },
      {
        url: "http://raspberrypi.local:9899/api",
      },
      {
        url: "https://express-api-demo-jyxx.onrender.com/api",
      },
    ],
    components: {
      securitySchemes: {
        ApiKeyAuth: {
          type: "apiKey",
          in: "header",
          name: "x-api-key",
          description: "API key required for all endpoints except /login and /health",
        },
        Workspace: {
          type: "apiKey",
          in: "header",
          name: "x-workspace",
          description:
            "Optional. Which workspace (copy of the users) to use: 1-64 letters, digits, '-' or '_'. " +
            "Defaults to the login key's own workspace, or 'default' for the fixed automation key.",
        },
      },
      parameters: {
        Workspace: {
          in: "header",
          name: "x-workspace",
          required: false,
          schema: { type: "string", pattern: "^[A-Za-z0-9_-]{1,64}$" },
          description: "Optional workspace name; see the API description.",
        },
      },
    },
    // Either the key alone, or the key plus a chosen workspace
    security: [{ ApiKeyAuth: [], Workspace: [] }, { ApiKeyAuth: [] }],
  },
  apis: ["./routes/*.js"],
};

const swaggerSpec = swaggerJSDoc(options);

module.exports = swaggerSpec;
