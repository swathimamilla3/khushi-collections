import { Router } from 'express';
import { homePage } from './home.service.js';

export function homeRoutes(): Router {
  const router = Router();
  router.get('/', async (req, res) => {
    res.json(await homePage((section, err) => req.log.error({ section, err }, 'home section failed')));
  });
  return router;
}
