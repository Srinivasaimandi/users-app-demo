/**
 * @author: srinivasaimandi
 */

const swaggerJSDoc = require("swagger-jsdoc");
const { ROLES, STATUSES, SKILLS, LIMITS, ACCESS_LEVELS, valuesOf } = require("./public/scripts/userOptions");
const PasswordRules = require("./public/scripts/passwordRules");
const { SORT_FIELDS, NO_ROLE } = require("./public/scripts/userQuery");

const sortValues = Object.keys(SORT_FIELDS).flatMap((field) => [field, `-${field}`]);

// Profile fields: optional on create; any not given get their default
const profileProperties = {
  role: { type: "string", nullable: true, enum: [...valuesOf(ROLES), null], description: "Default null" },
  country: {
    type: "string",
    nullable: true,
    example: "IN",
    description: "ISO 3166-1 alpha-2 code from GET /countries. Default null",
  },
  status: { type: "string", enum: valuesOf(STATUSES), default: "active" },
  skills: {
    type: "array",
    items: { type: "string", enum: valuesOf(SKILLS) },
    default: [],
    description: "Duplicates are dropped",
  },
  dateOfBirth: {
    type: "string",
    format: "date",
    nullable: true,
    example: "1994-06-15",
    description: `YYYY-MM-DD; the user must be ${LIMITS.minAge} to ${LIMITS.maxAge} years old. Default null`,
  },
  experience: {
    type: "integer",
    minimum: LIMITS.experienceMin,
    maximum: LIMITS.experienceMax,
    default: 0,
    description: "Years of experience",
  },
  bio: { type: "string", maxLength: LIMITS.bioMaxLength, default: "" },
  avatar: {
    type: "string",
    nullable: true,
    example: "data:image/png;base64,iVBORw0KGgo...",
    description: `A PNG, JPEG, GIF or WebP image as a base64 data URL, at most ${LIMITS.avatarMaxBytes / 1024} KB. Default null`,
  },
  access: {
    type: "string",
    enum: valuesOf(ACCESS_LEVELS),
    default: "viewer",
    description: "What the user may do once signed in: admins change and delete users, viewers only read",
  },
  twoFactor: {
    type: "boolean",
    default: false,
    description: "Ask for a code (sent to the user's email, see GET /mail) when they sign in",
  },
};

const accountProperties = {
  name: { type: "string" },
  email: { type: "string", format: "email" },
  username: { type: "string" },
  password: { type: "string", format: "password" },
};

const options = {
  definition: {
    openapi: "3.0.0",
    info: {
      title: "Users App API",
      version: "1.0.0",
      description:
        "API documentation for the Users App API. Get an API key from POST /login and click Authorize. " +
        "The same x-api-key header is required for GraphQL at /graphql. POST /login also sets a session cookie, " +
        "which works in place of the header (the web UI uses it). Sessions expire after 24 hours by default " +
        "(30 days with rememberMe); PUT /test/session shortens them for practice. " +
        "Login keys act as the user who signed in: admins can change users, viewers get 403 for anything but reads. " +
        "The fixed automation key acts as an admin. " +
        "Passwords are never returned in responses. " +
        "Each login key works on its own workspace (a private copy of the users); send an x-workspace " +
        "header to choose one by name. To use a workspace in \"Try it out\", click Authorize and fill in Workspace. " +
        "Timing practice: any endpoint (REST or GraphQL) waits first when sent an x-delay header or ?delay= parameter " +
        "(milliseconds up to 30000, or a range such as 500-3000 for a random wait), and x-chaos / ?chaos= " +
        "(a rate from 0 to 1, or on = 0.2) makes it randomly fail with a 500 or answer slowly. " +
        "PUT /test/timing saves both for the whole workspace. Delayed responses carry X-Delay-Applied; " +
        "X-Chaos says what chaos mode did (error or slow). An invalid value is a 400.",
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
        SessionCookie: {
          type: "apiKey",
          in: "cookie",
          name: "session",
          description: "Set by POST /login; the same value as the apiKey it returns",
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
      schemas: {
        NewUser: {
          type: "object",
          required: ["name", "email", "username", "password"],
          properties: { ...accountProperties, ...profileProperties },
        },
        UserUpdate: {
          type: "object",
          description: "Send only the fields to change. null clears role, country, dateOfBirth and avatar.",
          properties: { ...accountProperties, ...profileProperties },
        },
        User: {
          type: "object",
          properties: { id: { type: "integer" }, ...accountProperties, ...profileProperties },
        },
        ImportError: {
          type: "object",
          properties: {
            message: { type: "string", example: "2 rows have errors; no users were imported" },
            field: { type: "string", nullable: true, example: null },
            errors: {
              type: "array",
              description: "One entry per failing row (missing when the file as a whole can't be read)",
              items: {
                type: "object",
                properties: {
                  row: { type: "integer", example: 3, description: "Row number; the header is row 1" },
                  field: { type: "string", nullable: true, example: "email" },
                  message: { type: "string", example: "Email ann@example.com already exists" },
                },
              },
            },
          },
        },
        TimingSettings: {
          type: "object",
          properties: {
            workspace: { type: "string" },
            delay: {
              type: "string",
              nullable: true,
              example: "500-3000",
              description: 'Milliseconds ("1500") or a random range ("500-3000"); null when off',
            },
            chaos: { type: "number", example: 0.2, description: "Chance of a 500 error, and again of a slow answer; 0 when off" },
          },
        },
        Session: {
          type: "object",
          properties: {
            apiKey: { type: "string" },
            workspace: { type: "string" },
            expiresAt: { type: "string", format: "date-time" },
          },
        },
        Message: {
          type: "object",
          properties: { message: { type: "string" }, code: { type: "string", description: "Machine-readable reason, when there is one" } },
        },
        Mail: {
          type: "object",
          properties: {
            id: { type: "string", example: "m12" },
            to: { type: "string", format: "email" },
            subject: { type: "string", example: "Reset your Users App password" },
            text: { type: "string" },
            link: { type: "string", nullable: true, description: "The link in the email, if any (password reset)" },
            code: { type: "string", nullable: true, example: "482913", description: "The sign-in code, if any (two-step verification)" },
            sentAt: { type: "string", format: "date-time" },
            read: { type: "boolean" },
          },
        },
        PasswordRules: {
          type: "string",
          description: `Registration and password resets require: ${PasswordRules.RULES.map((rule) => rule.label.toLowerCase()).join("; ")}.`,
        },
        ValidationError: {
          type: "object",
          properties: {
            message: { type: "string", example: "Experience must be a whole number of years from 0 to 40" },
            field: { type: "string", nullable: true, example: "experience", description: "The field at fault" },
          },
        },
      },
      parameters: {
        ListQ: {
          in: "query",
          name: "q",
          schema: { type: "string" },
          description: "Text in the name, email or username, ignoring case (and spaces)",
        },
        ListRole: {
          in: "query",
          name: "role",
          schema: { type: "string", enum: [...valuesOf(ROLES), NO_ROLE] },
          description: `Only users with this role; "${NO_ROLE}" for users without one`,
        },
        ListStatus: {
          in: "query",
          name: "status",
          schema: { type: "string", enum: valuesOf(STATUSES) },
        },
        ListCountry: {
          in: "query",
          name: "country",
          schema: { type: "string", example: "IN" },
          description: "Country code",
        },
        ListSort: {
          in: "query",
          name: "sort",
          schema: { type: "string", enum: sortValues },
          description: 'Field to sort by; "-" in front for descending (e.g. -experience). Default: id',
        },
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
    security: [{ ApiKeyAuth: [], Workspace: [] }, { ApiKeyAuth: [] }, { SessionCookie: [] }],
  },
  apis: ["./routes/*.js"],
};

const swaggerSpec = swaggerJSDoc(options);

module.exports = swaggerSpec;
