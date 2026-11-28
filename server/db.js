// Opens ONE connection to MongoDB Atlas and reuses it.
//
// Why the caching? On Vercel, our API runs as a "serverless function": Vercel starts it when a
// request comes in and may keep it warm for the next few requests. Opening a new database
// connection on every request would be slow and would quickly hit Atlas's free-tier connection
// limit, so we keep the connection on `globalThis` and reuse it while the function is warm.

import mongoose from "mongoose";

const cached = globalThis.__pagemageMongo ?? (globalThis.__pagemageMongo = { promise: null });

export function connectDB() {
  if (!process.env.MONGODB_URI) {
    throw new Error("MONGODB_URI is not set. Copy .env.example to .env and add your Atlas connection string.");
  }
  if (!cached.promise) {
    cached.promise = mongoose.connect(process.env.MONGODB_URI).catch((err) => {
      cached.promise = null; // let the next request try again instead of caching the failure
      throw err;
    });
  }
  return cached.promise;
}
