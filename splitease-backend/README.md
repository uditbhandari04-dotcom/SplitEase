# SplitEase API

A REST backend for splitting group expenses (think Splitwise), built with **Node.js, Express, Prisma and PostgreSQL**.

> Status: 🚧 In development (Day 2 complete: refresh token rotation, logout, reuse detection)

## Tech Stack

- **Runtime:** Node.js (ES Modules)
- **Framework:** Express 5
- **ORM:** Prisma 6
- **Database:** PostgreSQL (Neon)
- **Auth:** JWT access tokens, rotating refresh tokens, bcrypt password hashing
- **Validation:** Zod
- **Security:** Helmet, CORS, cookie-parser

## Features

### Done
- [x] Project setup with Express + Prisma + Neon Postgres
- [x] Full relational schema (users, groups, expenses, splits, settlements, invites)
- [x] Register and login with validated input
- [x] Password hashing with bcrypt
- [x] JWT access tokens (15 min expiry)
- [x] Refresh tokens (7 days) in httpOnly cookies, stored as SHA-256 hashes
- [x] Refresh token rotation with reuse detection
- [x] Logout and logout from all devices
- [x] Protected `/auth/me` route via auth middleware

### Planned
- [ ] Google OAuth 2.0 login
- [ ] Groups, members and role-based access (Admin / Member)
- [ ] Expenses with equal, exact and percentage splits
- [ ] Balances and settlements
- [ ] Debt simplification (minimum transactions to settle up)
- [ ] Invite links
- [ ] Rate limiting, tests, deployment

## Authentication Design

| Token | Lifetime | Where it lives | Purpose |
|-------|----------|----------------|---------|
| Access token (JWT) | 15 minutes | `Authorization: Bearer` header (kept in memory on the client) | Authorizes API requests |
| Refresh token (random string) | 7 days | httpOnly cookie, scoped to `/auth` | Gets a new access token |

- **Hashed storage:** only the SHA-256 hash of each refresh token is stored, so a database leak doesn't expose usable tokens.
- **Rotation:** every `/auth/refresh` call revokes the old token and issues a new one, inside a single Prisma transaction.
- **Reuse detection:** if a revoked token is presented again, it is treated as stolen and all of that user's sessions are revoked.
- **Cookie flags:** `httpOnly` (not readable by JavaScript), `secure` and `sameSite=none` in production, `path=/auth`.

## Design Decisions

- **Money is stored as integers (paise)**, never floats, to avoid rounding errors.
- **Group membership** is a many-to-many join table (`GroupMember`) that also stores the role.
- **Same error message** for wrong email or wrong password, so attackers can't discover which emails exist.
- **Atomic writes** with `prisma.$transaction` for anything that touches multiple tables.

## Database Schema

```
User ──< GroupMember >── Group
User ──< Account            (OAuth provider links)
User ──< RefreshToken
Group ──< Expense ──< ExpenseSplit >── User
Group ──< Settlement
Group ──< Invite
```

## Getting Started

### Prerequisites
- Node.js 18+
- A PostgreSQL database (a free [Neon](https://neon.tech) project works)

### Setup

```bash
git clone <your-repo-url>
cd splitease-backend
npm install
```

Create a `.env` file in the project root:

```env
DATABASE_URL="postgresql://user:password@host/dbname?sslmode=require"
JWT_ACCESS_SECRET="a-long-random-string"
PORT=5001
```

Generate a secret with:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

Run the migrations and start the server:

```bash
npx prisma migrate dev
npm run dev
```

The API runs at `http://localhost:5001`.

> macOS note: port 5000 is used by AirPlay Receiver, so this project uses 5001.

## API Endpoints

| Method | Endpoint            | Auth    | Description                                         |
|--------|---------------------|---------|-----------------------------------------------------|
| GET    | `/health`           | No      | Health check                                        |
| POST   | `/auth/register`    | No      | Create an account, returns access token + sets cookie |
| POST   | `/auth/login`       | No      | Log in, returns access token + sets cookie          |
| POST   | `/auth/refresh`     | Cookie  | Rotate refresh token, returns a new access token    |
| POST   | `/auth/logout`      | Cookie  | Revoke the current refresh token                    |
| POST   | `/auth/logout-all`  | Bearer  | Revoke all refresh tokens for the user              |
| GET    | `/auth/me`          | Bearer  | Get the current user                                |

### Example

```bash
# Login (saves the refresh cookie)
curl -c cookies.txt -X POST localhost:5001/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"rahul@test.com","password":"password123"}'

# Get a new access token using the cookie
curl -b cookies.txt -c cookies.txt -X POST localhost:5001/auth/refresh

# Current user
curl localhost:5001/auth/me -H "Authorization: Bearer <accessToken>"
```

## Project Structure

```
splitease-backend/
├── prisma/
│   ├── schema.prisma
│   └── migrations/
├── src/
│   ├── lib/
│   │   ├── prisma.js
│   │   └── tokens.js
│   ├── middleware/auth.js
│   ├── routes/auth.routes.js
│   ├── app.js
│   └── server.js
├── .env            (not committed)
└── package.json
```

## License

MIT