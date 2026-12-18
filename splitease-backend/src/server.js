import "dotenv/config";
import app from "./app.js";

const PORT = process.env.PORT || 5001;

const server = app.listen(PORT, (err) => {
  if (err) {
    console.error("Failed to start:", err.message);
    process.exit(1);
  }
  console.log(`API running on port ${PORT}`);
});

server.on("error", (err) => {
  console.error("Server error:", err.message);
  process.exit(1);
});