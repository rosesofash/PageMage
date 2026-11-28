// Local development only: `npm run dev` → http://localhost:3000
// Serves the website files AND the API from one place, the same way Vercel does once deployed.
// (Vercel never runs this file; it uses api/index.js.)

import express from "express";
import { app } from "./server/app.js";

const PORT = process.env.PORT || 3000;

const site = express();
site.use(app); // /api/... routes
site.use(express.static(".", { extensions: ["html"] })); // index.html, css/, js/, img/ ...

site.listen(PORT, () => {
  console.log(`PageMage running at http://localhost:${PORT}`);
  console.log(`Health check:      http://localhost:${PORT}/api/health`);
});
