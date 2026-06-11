import { Router, Request, Response, NextFunction } from 'express';
import { body, param, validationResult } from 'express-validator';
import { pool } from '../db/pool';
import { authenticate, authorize } from '../middleware/auth';
import { AppError } from '../middleware/errorHandler';
import { Booking, Experience } from '../types';
import { v4 as uuidv4 } from 'uuid';

const router = Router();

// All booking routes require auth
router.use(authenticate);

// GET /bookings — list own bookings (admin sees all)
router.get('/', async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const isAdmin = req.user!.role === 'admin';
    const queryText = isAdmin
      ? `SELECT b.*, e.title as experience_title, e.destination, u.name as traveler_name
         FROM bookings b
         JOIN experiences e ON b.experience_id = e.id
         JOIN users u ON b.user_id = u.id
         ORDER BY b.created_at DESC`
      : `SELECT b.*, e.title as experience_title, e.destination
         FROM bookings b
         JOIN experiences e ON b.experience_id = e.id
         WHERE b.user_id = $1
         ORDER BY b.created_at DESC`;

    const params = isAdmin ? [] : [req.user!.userId];
    const result = await pool.query<Booking>(queryText, params);

    res.json({ success: true, data: result.rows });
  } catch (err) {
    next(err);
  }
});

// GET /bookings/:id
router.get(
  '/:id',
  [param('id').isUUID()],
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      res.status(400).json({ success: false, error: 'Invalid booking ID' });
      return;
    }

    try {
      const result = await pool.query<Booking>(
        `SELECT b.*, e.title as experience_title, e.destination, e.price as unit_price
         FROM bookings b
         JOIN experiences e ON b.experience_id = e.id
         WHERE b.id = $1`,
        [req.params.id]
      );

      if (result.rows.length === 0) {
        throw new AppError(404, 'Booking not found');
      }

      const booking = result.rows[0];

      if (req.user!.role !== 'admin' && booking.user_id !== req.user!.userId) {
        throw new AppError(403, 'Access denied');
      }

      res.json({ success: true, data: booking });
    } catch (err) {
      next(err);
    }
  }
);

// POST /bookings — create a booking
router.post(
  '/',
  [
    body('experience_id').isUUID(),
    body('participants').isInt({ min: 1, max: 50 }),
    body('booking_date').isISO8601(),
    body('notes').optional().trim().isLength({ max: 500 }),
  ],
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      res.status(400).json({ success: false, error: 'Validation failed', details: errors.array() });
      return;
    }

    const { experience_id, participants, booking_date, notes } = req.body;

    try {
      const expResult = await pool.query<Experience>(
        'SELECT * FROM experiences WHERE id = $1 AND is_active = true',
        [experience_id]
      );

      if (expResult.rows.length === 0) {
        throw new AppError(404, 'Experience not found or unavailable');
      }

      const experience = expResult.rows[0];

      if (participants > experience.max_participants) {
        throw new AppError(400, `Maximum participants for this experience is ${experience.max_participants}`);
      }

      // deliberate issue: no check for overbooking across concurrent bookings (race condition)
      const totalPrice = parseFloat(experience.price.toString()) * parseInt(participants, 10);
      const id = uuidv4();

      const result = await pool.query<Booking>(
        `INSERT INTO bookings (id, experience_id, user_id, participants, total_price, booking_date, notes)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         RETURNING *`,
        [id, experience_id, req.user!.userId, participants, totalPrice, booking_date, notes]
      );

      res.status(201).json({ success: true, data: result.rows[0] });
    } catch (err) {
      next(err);
    }
  }
);

// PATCH /bookings/:id/status — update booking status
router.patch(
  '/:id/status',
  authorize('admin', 'provider'),
  [
    param('id').isUUID(),
    body('status').isIn(['confirmed', 'cancelled', 'completed']),
  ],
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      res.status(400).json({ success: false, error: 'Validation failed', details: errors.array() });
      return;
    }

    try {
      const result = await pool.query<Booking>(
        `UPDATE bookings SET status = $1, updated_at = NOW() WHERE id = $2 RETURNING *`,
        [req.body.status, req.params.id]
      );

      if (result.rows.length === 0) {
        throw new AppError(404, 'Booking not found');
      }

      res.json({ success: true, data: result.rows[0] });
    } catch (err) {
      next(err);
    }
  }
);

// DELETE /bookings/:id — traveler cancels own booking (pending only)
router.delete(
  '/:id',
  [param('id').isUUID()],
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const result = await pool.query<Booking>(
        'SELECT * FROM bookings WHERE id = $1',
        [req.params.id]
      );

      if (result.rows.length === 0) {
        throw new AppError(404, 'Booking not found');
      }

      const booking = result.rows[0];

      if (req.user!.role !== 'admin' && booking.user_id !== req.user!.userId) {
        throw new AppError(403, 'Access denied');
      }

      if (booking.status !== 'pending') {
        throw new AppError(400, 'Only pending bookings can be cancelled');
      }

      await pool.query(
        "UPDATE bookings SET status = 'cancelled', updated_at = NOW() WHERE id = $1",
        [req.params.id]
      );

      res.json({ success: true, message: 'Booking cancelled' });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
