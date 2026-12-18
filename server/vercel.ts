// Vercel serverless entry: the same Express app, without app.listen or static files (Vercel serves dist/ itself).
import { app } from "./app.js";
export default app;
