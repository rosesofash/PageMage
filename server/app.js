// The Express app: plugs the middleware and routes together. It does NOT start a server itself.
//   - On Vercel, api/index.js hands this app to Vercel, which runs it per request.
//   - On your laptop, dev-server.js runs it on http://localhost:3000.

import express from "express";
import mongoose from "mongoose";
import { connectDB } from "./db.js";
import { requireOwner } from "./middleware/owner.js";
import { libraryRouter } from "./routes/library.js";
import { booksRouter } from "./routes/books.js";

export const app = express();

app.use(express.json({ limit: "100kb" })); // read JSON request bodies into req.body

// Make sure the database is connected before any /api route runs.
app.use("/api", async (req, res, next) => {
  await connectDB();
  next();
});

// Health check (F1): is the server up and can it reach Atlas?
app.get("/api/health", (req, res) => {
  res.json({ ok: true, database: mongoose.connection.readyState === 1 ? "connected" : "not connected" });
});

app.use("/api/library", requireOwner, libraryRouter);
app.use("/api/books", requireOwner, booksRouter);

// Any other /api/... URL
app.use("/api", (req, res) => res.status(404).json({ error: `No route for ${req.method} ${req.originalUrl}` }));

// Error handler: Express sends any error thrown in a route here (4 arguments = error handler).
app.use((err, req, res, next) => {
  if (err.name === "ValidationError") {
    // Mongoose said no, e.g. rating 7 or a missing title. Send back the readable messages.
    return res.status(400).json({ error: Object.values(err.errors).map((e) => e.message).join(". ") });
  }
  if (err.name === "CastError") return res.status(400).json({ error: `"${err.value}" isn't a valid id` });
  if (err.code === 11000) return res.status(409).json({ error: "That already exists" }); // unique index clash
  if (err.type === "entity.parse.failed") return res.status(400).json({ error: "The request body isn't valid JSON" });
  console.error(err);
  res.status(500).json({ error: "Something went wrong on the server" });
});
