import request from 'supertest';
import jwt from 'jsonwebtoken';
import { createApp } from '../app';
import { pool } from '../db/pool';
import { config } from '../config';

jest.mock('../db/pool', () => ({
  pool: {
    query: jest.fn(),
    connect: jest.fn(),
    on: jest.fn(),
  },
}));

const app = createApp();
const mockQuery = pool.query as jest.Mock;

function makeToken(role = 'traveler', userId = 'user-123') {
  return jwt.sign({ userId, email: 'test@example.com', role }, config.jwt.secret, { expiresIn: '1h' });
}

beforeEach(() => {
  jest.clearAllMocks();
});

describe('GET /api/v1/experiences', () => {
  it('returns paginated experiences without auth', async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [{ count: '2' }] })
      .mockResolvedValueOnce({
        rows: [
          { id: 'exp-1', title: 'Flamenco Evening', destination: 'Seville, Spain' },
          { id: 'exp-2', title: 'Hot Air Balloon', destination: 'Cappadocia, Turkey' },
        ],
      });

    const res = await request(app).get('/api/v1/experiences');

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data).toHaveLength(2);
    expect(res.body.pagination).toBeDefined();
    expect(res.body.pagination.total).toBe(2);
  });

  it('supports category filter', async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [{ count: '1' }] })
      .mockResolvedValueOnce({ rows: [{ id: 'exp-1', category: 'culture' }] });

    const res = await request(app).get('/api/v1/experiences?category=culture');

    expect(res.status).toBe(200);
    expect(mockQuery).toHaveBeenCalledTimes(2);
  });

  // TODO: test destination filter (case-insensitive search)
  // TODO: test price range filter (minPrice + maxPrice)
  // TODO: test pagination (page=2&limit=5)
});

describe('GET /api/v1/experiences/:id', () => {
  it('returns 400 for non-UUID id', async () => {
    const res = await request(app).get('/api/v1/experiences/not-a-uuid');
    expect(res.status).toBe(400);
  });

  it('returns 404 when experience not found', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] });

    const res = await request(app).get('/api/v1/experiences/550e8400-e29b-41d4-a716-446655440000');
    expect(res.status).toBe(404);
  });

  // TODO: test successful retrieval returns full experience object
});

describe('POST /api/v1/experiences', () => {
  it('returns 401 without authentication', async () => {
    const res = await request(app)
      .post('/api/v1/experiences')
      .send({ title: 'Test Experience', destination: 'Paris', category: 'culture', price: 50, duration_minutes: 60, max_participants: 10 });

    expect(res.status).toBe(401);
  });

  it('returns 403 for traveler role', async () => {
    const token = makeToken('traveler');

    const res = await request(app)
      .post('/api/v1/experiences')
      .set('Authorization', `Bearer ${token}`)
      .send({ title: 'Test Experience', destination: 'Paris', category: 'culture', price: 50, duration_minutes: 60, max_participants: 10 });

    expect(res.status).toBe(403);
  });

  it('creates experience for provider role', async () => {
    const token = makeToken('provider', 'provider-uuid');

    mockQuery.mockResolvedValueOnce({
      rows: [{
        id: 'new-exp-uuid',
        title: 'Test Experience',
        destination: 'Paris',
        category: 'culture',
        price: 50.00,
        duration_minutes: 60,
        max_participants: 10,
        created_by: 'provider-uuid',
      }],
    });

    const res = await request(app)
      .post('/api/v1/experiences')
      .set('Authorization', `Bearer ${token}`)
      .send({
        title: 'Test Experience',
        destination: 'Paris',
        category: 'culture',
        price: 50,
        duration_minutes: 60,
        max_participants: 10,
      });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.title).toBe('Test Experience');
  });

  // TODO: test validation — missing required fields
  // TODO: test invalid category value is rejected
  // TODO: test PATCH /experiences/:id — only owner can update
  // TODO: test DELETE /experiences/:id — admin only
});
