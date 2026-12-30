import Fastify from "fastify";
import { customAlphabet } from "nanoid";
import { fileURLToPath } from "node:url";

const ALPHABET =
  "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ1234567890";
const DEFAULT_SIZE = 16;
const generatePassword = customAlphabet(ALPHABET, DEFAULT_SIZE);

// Build the app without starting a server, so tests can call app.inject().
export function buildApp(options = {}) {
  const app = Fastify(options);

  app.route({
    method: "GET",
    url: "/",
    schema: {
      querystring: {
        type: "object",
        properties: {
          // GET /?size=32 returns a 32-character password.
          size: { type: "integer", minimum: 8, maximum: 128, default: DEFAULT_SIZE },
        },
      },
      response: {
        200: {
          type: "object",
          properties: {
            password: { type: "string" },
            success: { type: "boolean" },
            createdAt: { type: "number" },
          },
        },
      },
    },
    handler: async (request) => {
      return {
        password: generatePassword(request.query.size),
        createdAt: Date.now(),
        success: true,
      };
    },
  });

  return app;
}

// Listen only when run directly (`node index.js`), not when imported.
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const app = buildApp({ logger: true });
  try {
    await app.listen({ port: Number(process.env.PORT) || 3000 });
  } catch (err) {
    app.log.error(err);
    process.exit(1);
  }
}
