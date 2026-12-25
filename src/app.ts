import express from "express";
import chatRoutes from "./routes/chat.routes";

const app = express();

// Middleware
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Routes
app.use("/api/chats", chatRoutes);

// Health check
app.get("/", (req, res) => {
  res.json({
    success: true,
    message: "Chat Backend API is running!"
  });
});

export default app;