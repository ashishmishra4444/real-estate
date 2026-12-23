import express from "express";
import { chatWithAi } from "../controllers/aiControllers";
import { optionalAuthMiddleware } from "../middleware/authMiddleware";

const router = express.Router();

router.post("/chat", optionalAuthMiddleware, chatWithAi);

export default router;