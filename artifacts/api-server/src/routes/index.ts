import { Router, type IRouter } from "express";
import healthRouter from "./health";
import documentsRouter from "./documents";
import chaptersRouter from "./chapters";
import sessionsRouter from "./sessions";
import streakRouter from "./streak";
import storageRouter from "./storage";
import aiRouter from "./ai";

const router: IRouter = Router();

router.use(healthRouter);
router.use(documentsRouter);
router.use(chaptersRouter);
router.use(sessionsRouter);
router.use(streakRouter);
router.use(storageRouter);
router.use(aiRouter);

export default router;
