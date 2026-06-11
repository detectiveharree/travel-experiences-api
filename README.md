# Travel Experiences API

Amadeus Innovation Studio — Travel Experiences & Booking Microservice

A REST API for discovering, listing, and booking curated travel experiences. Built as a TypeScript/Node.js microservice with PostgreSQL, intended to plug into Travel Storefront or Discover product surfaces.

---

## Stack

- **Runtime**: Node.js 20 + TypeScript 5
- **Framework**: Express 4
- **Database**: PostgreSQL 16 via `pg` (node-postgres)
- **Auth**: JWT (jsonwebtoken) + bcryptjs
- **Validation**: express-validator
- **Logging**: Winston
- **Testing**: Jest + Supertest
- **CI/CD**: GitHub Actions → Azure Container Apps

---

## Quick Start

```bash
# 1. Install dependencies
npm install

# 2. Copy and configure env
cp .env.example .env

# 3. Start Postgres (via Docker Compose)
docker-compose up postgres -d

# 4. Run migrations
npm run db:migrate

# 5. Seed sample data
npm run db:seed

# 6. Start dev server
npm run dev
```

Or run the full stack with Docker Compose:

```bash
docker-compose up --build
```

---

## API Endpoints

### Auth
| Method | Path | Auth | Description |
|--------|------|------|-------------|
| POST | `/api/v1/auth/register` | — | Register a new user |
| POST | `/api/v1/auth/login` | — | Login and receive JWT |

### Experiences
| Method | Path | Auth | Description |
|--------|------|------|-------------|
| GET | `/api/v1/experiences` | — | List experiences (paginated, filterable) |
| GET | `/api/v1/experiences/:id` | — | Get experience detail |
| POST | `/api/v1/experiences` | provider/admin | Create experience |
| PATCH | `/api/v1/experiences/:id` | provider (own) / admin | Update experience |
| DELETE | `/api/v1/experiences/:id` | admin | Deactivate experience |

### Bookings
| Method | Path | Auth | Description |
|--------|------|------|-------------|
| GET | `/api/v1/bookings` | required | List own bookings (admin: all) |
| GET | `/api/v1/bookings/:id` | required | Get booking detail |
| POST | `/api/v1/bookings` | required | Create booking |
| PATCH | `/api/v1/bookings/:id/status` | provider/admin | Update booking status |
| DELETE | `/api/v1/bookings/:id` | required | Cancel pending booking |

### Health
| Method | Path | Description |
|--------|------|-------------|
| GET | `/health` | Service health + DB connectivity |

---

## Query Parameters (GET /experiences)

| Param | Type | Description |
|-------|------|-------------|
| `page` | integer | Page number (default: 1) |
| `limit` | integer | Results per page (default: 20, max: 100) |
| `destination` | string | Filter by destination (case-insensitive partial match) |
| `category` | string | Filter by category (`culture`, `adventure`, `leisure`, `food`, `wellness`, `sports`) |
| `minPrice` | float | Minimum price filter |
| `maxPrice` | float | Maximum price filter |

---

## User Roles

| Role | Capabilities |
|------|-------------|
| `traveler` | Browse experiences, create/view/cancel own bookings |
| `provider` | All traveler + create/update own experiences, manage booking status |
| `admin` | Full access |

---

## Known Issues / Code Quality Notes

> These are deliberate and intended for review/improvement:

1. **`src/routes/auth.ts`** — login path reveals user existence timing difference (no constant-time comparison)
2. **`src/routes/bookings.ts`** — overbooking race condition: no `SELECT FOR UPDATE` or advisory lock when checking `max_participants`
3. **`src/middleware/errorHandler.ts`** — error detail leaks in non-production (acceptable in dev, but gate should be explicit)

---

## Running Tests

```bash
npm test
npm run test:coverage
```

Test coverage is intentionally incomplete — the following areas need tests:

- `POST /auth/login` happy path and wrong-password case
- Booking creation with overbooking scenario
- `PATCH /experiences/:id` — ownership enforcement
- `DELETE /bookings/:id` — non-pending booking rejection
- Filter combinations on `GET /experiences`

---

## Environment Variables

See `.env.example` for the full list.

| Variable | Default | Description |
|----------|---------|-------------|
| `PORT` | `3000` | HTTP port |
| `DB_HOST` | `localhost` | PostgreSQL host |
| `DB_NAME` | `travel_experiences` | Database name |
| `JWT_SECRET` | — | **Required in production** |
| `JWT_EXPIRES_IN` | `7d` | Token expiry |
