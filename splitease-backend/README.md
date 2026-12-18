# SplitEase API

A REST backend for splitting group expenses (think Splitwise), built with **Node.js, Express, Prisma and PostgreSQL**.

> Status: 🚧 In development (Day 1 complete: setup, database schema, register/login with JWT access token)

## Tech Stack

- **Runtime:** Node.js (ES Modules)
- **Framework:** Express 5
- **ORM:** Prisma 6
- **Database:** PostgreSQL (Neon)
- **Auth:** JWT, bcrypt password hashing
- **Validation:** Zod
- **Security:** Helmet, CORS, cookie-parser

## Features

### Done
- [x] Project setup with Express + Prisma + Neon Postgres
- [x] Full relational schema (users, groups, expenses, splits, settlements, invites)
- [x] Register and login with validated input
- [x] Password hashing with bcrypt
- [x] JWT access tokens (15 min expiry)
- [x] Protected `/auth/me` route via auth middleware

### Planned
- [ ] Refresh token rotation (httpOnly cookie) and logout
- [ ] Google OAuth 2.0 login
- [ ] Groups, members and role-based access (Admin / Member)
- [ ] Expenses with equal, exact and percentage splits
- [ ] Balances and settlements
- [ ] Debt simplification (minimum transactions to settle up)
- [ ] Invite links
- [ ] Rate limiting, tests, deployment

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

| Method | Endpoint         | Auth   | Description                          |
|--------|------------------|--------|--------------------------------------|
| GET    | `/health`        | No     | Health check                         |
| POST   | `/auth/register` | No     | Create an account, returns JWT       |
| POST   | `/auth/login`    | No     | Log in, returns JWT                  |
| GET    | `/auth/me`       | Bearer | Get the current user                 |

### Example

```bash
# Register
curl -X POST localhost:5001/auth/register \
  -H "Content-Type: application/json" \
  -d '{"name":"Rahul","email":"rahul@test.com","password":"password123"}'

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
│   ├── lib/prisma.js
│   ├── middleware/auth.js
│   ├── routes/auth.routes.js
│   ├── app.js
│   └── server.js
├── .env            (not committed)
└── package.json
```

## License

MIT