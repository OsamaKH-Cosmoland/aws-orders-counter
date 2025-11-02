import type { APIGatewayProxyHandler } from "aws-lambda";
import { getDb } from "./db.js";

const ORDERS_COLLECTION_ENV = "ORDERS_COLLECTION";

export const handler: APIGatewayProxyHandler = async () => {
  const collectionName = process.env[ORDERS_COLLECTION_ENV] ?? "orders";
  const db = await getDb();
  const count = await db.collection(collectionName).countDocuments({});

  console.log(`Order count: ${count}`);

  return {
    statusCode: 200,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ count })
  };
};

export default handler;
