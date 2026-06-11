import { Router, Request, Response, NextFunction } from 'express';
import { body, query, param, validationResult } from 'express-validator';
import { pool } from '../db/pool';
import { authenticate, authorize } from '../middleware/auth';
import { AppError } from '../middleware/errorHandler';
import { Experience } from '../types';
import { v4 as uuidv4 } from 'uuid';

const router = Router();

// GET /experiences — public, paginated, filterable
router.get(
  '/',
  [
    query('page').optional().isInt({ min: 1 }),
    query('limit').optional().isInt({ min: 1, max: 100 }),
    query('destination').optional().trim(),
    query('category').optional().trim(),
    query('minPrice').optional().isFloat({ min: 0 }),
    query('maxPrice').optional().isFloat({ min: 0 }),
  ],
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const page = parseInt(req.query.page as string || '1', 10);
      const limit = parseInt(req.query.limit as string || '20', 10);
      const offset = (page - 1) * limit;

      // deliberate issue: no parameterised filter building — SQL constructed with raw string concat for category/destination
      let whereClause = 'WHERE e.is_active = true';
      const params: (string | number)[] = [];
      let paramIdx = 1;

      if (req.query.destination) {
        whereClause += ` AND e.destination ILIKE '%' || $${paramIdx} || '%'`;
        params.push(req.query.destination as string);
        paramIdx++;
      }

      if (req.query.category) {
        whereClause += ` AND e.category = $${paramIdx}`;
        params.push(req.query.category as string);
        paramIdx++;
      }

      if (req.query.minPrice) {
        whereClause += ` AND e.price >= $${paramIdx}`;
        params.push(parseFloat(req.query.minPrice as string));
        paramIdx++;
      }

      if (req.query.maxPrice) {
        whereClause += ` AND e.price <= $${paramIdx}`;
        params.push(parseFloat(req.query.maxPrice as string));
        paramIdx++;
      }

      const countResult = await pool.query(
        `SELECT COUNT(*) FROM experiences e ${whereClause}`,
        params
      );
      const total = parseInt(countResult.rows[0].count, 10);

      const result = await pool.query<Experience>(
        `SELECT e.*, u.name as provider_name
         FROM experiences e
         LEFT JOIN users u ON e.created_by = u.id
         ${whereClause}
         ORDER BY e.created_at DESC
         LIMIT $${paramIdx} OFFSET $${paramIdx + 1}`,
        [...params, limit, offset]
      );

      res.json({
        success: true,
        data: result.rows,
        pagination: {
          page,
          limit,
          total,
          totalPages: Math.ceil(total / limit),
        },
      });
    } catch (err) {
      next(err);
    }
  }
);

// GET /experiences/:id — public
router.get(
  '/:id',
  [param('id').isUUID()],
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      res.status(400).json({ success: false, error: 'Invalid experience ID' });
      return;
    }

    try {
      const result = await pool.query<Experience>(
        `SELECT e.*, u.name as provider_name
         FROM experiences e
         LEFT JOIN users u ON e.created_by = u.id
         WHERE e.id = $1 AND e.is_active = true`,
        [req.params.id]
      );

      if (result.rows.length === 0) {
        throw new AppError(404, 'Experience not found');
      }

      res.json({ success: true, data: result.rows[0] });
    } catch (err) {
      next(err);
    }
  }
);

// POST /experiences — provider or admin only
router.post(
  '/',
  authenticate,
  authorize('provider', 'admin'),
  [
    body('title').trim().isLength({ min: 3, max: 255 }),
    body('destination').trim().notEmpty(),
    body('category').isIn(['culture', 'adventure', 'leisure', 'food', 'wellness', 'sports']),
    body('price').isFloat({ min: 0 }),
    body('duration_minutes').isInt({ min: 15 }),
    body('max_participants').isInt({ min: 1 }),
    body('description').optional().trim(),
    body('image_url').optional().isURL(),
  ],
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      res.status(400).json({ success: false, error: 'Validation failed', details: errors.array() });
      return;
    }

    try {
      const { title, description, destination, category, price, duration_minutes, max_participants, image_url } = req.body;
      const id = uuidv4();

      const result = await pool.query<Experience>(
        `INSERT INTO experiences (id, title, description, destination, category, price, duration_minutes, max_participants, image_url, created_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
         RETURNING *`,
        [id, title, description, destination, category, price, duration_minutes, max_participants, image_url, req.user!.userId]
      );

      res.status(201).json({ success: true, data: result.rows[0] });
    } catch (err) {
      next(err);
    }
  }
);

// PATCH /experiences/:id — provider (own) or admin
router.patch(
  '/:id',
  authenticate,
  authorize('provider', 'admin'),
  [
    param('id').isUUID(),
    body('title').optional().trim().isLength({ min: 3, max: 255 }),
    body('price').optional().isFloat({ min: 0 }),
    body('is_active').optional().isBoolean(),
  ],
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      res.status(400).json({ success: false, error: 'Validation failed', details: errors.array() });
      return;
    }

    try {
      const existing = await pool.query<Experience>(
        'SELECT * FROM experiences WHERE id = $1',
        [req.params.id]
      );

      if (existing.rows.length === 0) {
        throw new AppError(404, 'Experience not found');
      }

      const exp = existing.rows[0];

      // Only owner or admin can update
      if (req.user!.role !== 'admin' && exp.created_by !== req.user!.userId) {
        throw new AppError(403, 'You can only update your own experiences');
      }

      const allowedFields = ['title', 'description', 'price', 'max_participants', 'image_url', 'is_active'];
      const updates: string[] = [];
      const values: unknown[] = [];
      let idx = 1;

      for (const field of allowedFields) {
        if (req.body[field] !== undefined) {
          updates.push(`${field} = $${idx}`);
          values.push(req.body[field]);
          idx++;
        }
      }

      if (updates.length === 0) {
        res.status(400).json({ success: false, error: 'No valid fields to update' });
        return;
      }

      updates.push(`updated_at = NOW()`);
      values.push(req.params.id);

      const result = await pool.query<Experience>(
        `UPDATE experiences SET ${updates.join(', ')} WHERE id = $${idx} RETURNING *`,
        values
      );

      res.json({ success: true, data: result.rows[0] });
    } catch (err) {
      next(err);
    }
  }
);

// DELETE /experiences/:id — admin only
router.delete(
  '/:id',
  authenticate,
  authorize('admin'),
  [param('id').isUUID()],
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const result = await pool.query(
        'UPDATE experiences SET is_active = false, updated_at = NOW() WHERE id = $1 RETURNING id',
        [req.params.id]
      );

      if (result.rows.length === 0) {
        throw new AppError(404, 'Experience not found');
      }

      res.json({ success: true, message: 'Experience deactivated' });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
