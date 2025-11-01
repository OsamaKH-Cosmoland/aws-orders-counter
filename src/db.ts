import { SecretsManagerClient, GetSecretValueCommand } from "@aws-sdk/client-secrets-manager";
import { Db, MongoClient } from "mongodb";

const secretsClient = new SecretsManagerClient({});

let cachedSecretPromise: Promise<string> | null = null;
let cachedClientPromise: Promise<MongoClient> | null = null;
let cachedDbPromise: Promise<Db> | null = null;
let overrideDbFactory: (() => Promise<Db>) | null = null;

export function __setDbFactory(factory: (() => Promise<Db>) | null): void {
  overrideDbFactory = factory;
  cachedSecretPromise = null;
  cachedClientPromise = null;
  cachedDbPromise = null;
}

async function getMongoUri(): Promise<string> {
  if (!cachedSecretPromise) {
    cachedSecretPromise = (async () => {
      const secretId = process.env.MONGODB_URI_SECRET_ID;
      if (!secretId) {
        throw new Error("Environment variable MONGODB_URI_SECRET_ID is not set.");
      }

      const command = new GetSecretValueCommand({ SecretId: secretId });
      const response = await secretsClient.send(command);

      const rawSecret =
        response.SecretString ??
        (response.SecretBinary ? Buffer.from(response.SecretBinary).toString("utf-8") : undefined);

      if (!rawSecret) {
        throw new Error(`Secret ${secretId} does not contain a string or binary value.`);
      }

      const trimmed = rawSecret.trim();
      if (!trimmed) {
        throw new Error(`Secret ${secretId} is empty.`);
      }

      try {
        const parsed = JSON.parse(trimmed);

        if (typeof parsed === "string" && parsed) {
          return parsed;
        }

        if (parsed && typeof parsed === "object") {
          const candidate =
            (typeof parsed.connectionString === "string" && parsed.connectionString) ||
            (typeof parsed.uri === "string" && parsed.uri) ||
            (typeof parsed.url === "string" && parsed.url) ||
            (typeof parsed.MONGODB_URI === "string" && parsed.MONGODB_URI);

          if (candidate) {
            return candidate;
          }
        }
      } catch {
        // Secret was not JSON or did not contain a usable field, fall back to the raw string.
      }

      return trimmed;
    })().catch((error) => {
      cachedSecretPromise = null;
      throw error;
    });
  }

  return cachedSecretPromise;
}

async function getClient(): Promise<MongoClient> {
  if (!cachedClientPromise) {
    cachedClientPromise = (async () => {
      const uri = await getMongoUri();
      const client = new MongoClient(uri, { maxPoolSize: 3 });
      await client.connect();
      return client;
    })().catch((error) => {
      cachedClientPromise = null;
      throw error;
    });
  }

  return cachedClientPromise;
}

export async function getDb(): Promise<Db> {
  if (overrideDbFactory) {
    return overrideDbFactory();
  }

  if (!cachedDbPromise) {
    cachedDbPromise = (async () => {
      const client = await getClient();
      const dbName = process.env.MONGODB_DB_NAME;
      return dbName ? client.db(dbName) : client.db();
    })().catch((error) => {
      cachedDbPromise = null;
      throw error;
    });
  }

  return cachedDbPromise;
}
