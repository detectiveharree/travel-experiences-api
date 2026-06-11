import request from 'supertest';
import { createApp } from '../app';
import { pool } from '../db/pool';

jest.mock('../db/pool', () => ({
  pool: {
    query: jest.fn(),
    connect: jest.fn(),
    on: jest.fn(),
  },
}));

const app = createApp();
const mockQuery = pool.query as jest.Mock;

beforeEach(() => {
  jest.clearAllMocks();
});

describe('POST /api/v1/auth/register', () => {
  it('returns 400 when email is invalid', async () => {
    const res = await request(app)
      .post('/api/v1/auth/register')
      .send({ email: 'not-an-email', password: 'Password123!', name: 'Test User' });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
  });

  it('returns 400 when password is too weak', async () => {
    const res = await request(app)
      .post('/api/v1/auth/register')
      .send({ email: 'test@example.com', password: 'weak', name: 'Test User' });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
  });

  it('returns 409 when email already exists', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ id: 'existing-uuid' }] });

    const res = await request(app)
      .post('/api/v1/auth/register')
      .send({ email: 'existing@example.com', password: 'Password123!', name: 'Test User' });

    expect(res.status).toBe(409);
    expect(res.body.success).toBe(false);
  });

  it('returns 201 with token on successful registration', async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [] }) // no existing user
      .mockResolvedValueOnce({
        rows: [{
          id: 'new-uuid',
          email: 'new@example.com',
          name: 'New User',
          role: 'traveler',
        }],
      });

    const res = await request(app)
      .post('/api/v1/auth/register')
      .send({ email: 'new@example.com', password: 'Password123!', name: 'New User' });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data).toHaveProperty('token');
    expect(res.body.data.user.email).toBe('new@example.com');
  });
});

describe('POST /api/v1/auth/login', () => {
  it('returns 400 on missing credentials', async () => {
    const res = await request(app)
      .post('/api/v1/auth/login')
      .send({});

    expect(res.status).toBe(400);
  });

  // TODO: add test for successful login with valid credentials
  // TODO: add test for login with wrong password returns 401
  // TODO: add test for brute-force protection / lockout after N attempts
});
