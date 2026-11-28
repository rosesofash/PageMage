// Vercel turns every file in /api into a serverless function. This one hands all /api requests
// to our Express app (vercel.json rewrites /api/anything → here, keeping the original URL).
import { app } from "../server/app.js";

export default app;
