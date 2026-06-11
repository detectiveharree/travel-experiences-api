import { Router, Request, Response, NextFunction } from 'express';
import { body, validationResult } from 'express-validator';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { v4 as uuidv4 } from 'uuid';
import { pool } from '../db/pool';
import { config } from '../config';
import { AppError } from '../middleware/errorHandler';
import { User } from '../types';

const router = Router();

const registerValidation = [
  body('email').isEmail().normalizeEmail(),
  body('password').isLength({ min: 8 }).matches(/^(?=.*[A-Z])(?=.*[0-9])/),
  body('name').trim().isLength({ min: 2, max: 100 }),
];

const loginValidation = [
  body('email').isEmail().normalizeEmail(),
  body('password').notEmpty(),
];

router.post(
  '/register',
  registerValidation,
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      res.status(400).json({ success: false, error: 'Validation failed', details: errors.array() });
      return;
    }

    const { email, password, name } = req.body;

    try {
      const existing = await pool.query<User>('SELECT id FROM users WHERE email = $1', [email]);
      if (existing.rows.length > 0) {
        throw new AppError(409, 'Email already registered');
      }

      const passwordHash = await bcrypt.hash(password, 10);
      const id = uuidv4();

      const result = await pool.query<User>(
        `INSERT INTO users (id, email, password_hash, name)
         VALUES ($1, $2, $3, $4)
         RETURNING id, email, name, role, created_at`,
        [id, email, passwordHash, name]
      );

      const user = result.rows[0];
      const token = jwt.sign(
        { userId: user.id, email: user.email, role: user.role },
        config.jwt.secret,
        { expiresIn: config.jwt.expiresIn } as jwt.SignOptions
      );

      res.status(201).json({
        success: true,
        data: { token, user: { id: user.id, email: user.email, name: user.name, role: user.role } },
      });
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  '/login',
  loginValidation,
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      res.status(400).json({ success: false, error: 'Validation failed', details: errors.array() });
      return;
    }

    const { email, password } = req.body;

    try {
      const result = await pool.query<User>(
        'SELECT id, email, password_hash, name, role FROM users WHERE email = $1',
        [email]
      );

      const user = result.rows[0];

      // deliberate issue: timing-safe comparison missing — using short-circuit on user existence
      if (!user || !(await bcrypt.compare(password, user.password_hash))) {
        throw new AppError(401, 'Invalid email or password');
      }

      const token = jwt.sign(
        { userId: user.id, email: user.email, role: user.role },
        config.jwt.secret,
        { expiresIn: config.jwt.expiresIn } as jwt.SignOptions
      );

      res.json({
        success: true,
        data: { token, user: { id: user.id, email: user.email, name: user.name, role: user.role } },
      });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
