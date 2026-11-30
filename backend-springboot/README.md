# AI Decor Spring Boot backend

This Java implementation provides the two routes currently used by the frontend:

- `GET /api/health`
- `POST /api/ai/design` (`multipart/form-data`: `roomImage`, `style`, `furniture`, optional repeated `furnitureImages`)

Requires Java 17+ and Maven. Configure the same provider values used by the Node backend (`IMAGE_PROVIDER`, `CF_ACCOUNT_ID`, `CF_API_TOKEN`, or `GEMINI_API_KEY`). Environment variables are read directly; do not put secrets in frontend files.

Run from this directory with `mvn spring-boot:run`. It listens on port 5000 by default, so stop the Node backend first or set `PORT=5001` while running both. The frontend URL is currently hard-coded to `http://localhost:5000/api/ai/design`.

This initial migration keeps the existing Node backend untouched. Unlike the Node implementation, this version does not yet resize and normalize source images before provider requests. Its implementation uses the Java HTTP client for Cloudflare and Gemini calls.

## Accounts and database

The backend also provides account registration and session authentication. PostgreSQL stores normalized email addresses and BCrypt password hashes in the `users` table; raw passwords are never stored. A unique constraint prevents duplicate email addresses. A server session cookie represents the signed-in user.

Start the local database with Docker Compose:

```powershell
docker compose up -d postgres
```

The default local connection is `jdbc:postgresql://localhost:5432/aidecor` with username and password `aidecor`. Override the connection with `DATABASE_URL`, `DATABASE_USERNAME`, and `DATABASE_PASSWORD` for another PostgreSQL instance. The Compose credentials are for local development; configure secure credentials and access controls for a deployed database.

Run Spring Boot after PostgreSQL is ready:

```powershell
mvn spring-boot:run
```

The auth API is JSON based:

- `GET /api/auth/csrf` creates/returns a CSRF token and session cookie.
- `POST /api/auth/register` accepts `{ "name", "email", "password" }` and creates an account, then signs in that user.
- `POST /api/auth/login` accepts `{ "email", "password" }` and signs in.
- `GET /api/auth/me` returns `{ "authenticated": false }` or the public user profile.
- `POST /api/auth/logout` ends the session.

For registration, login, and logout, send the session cookie and the `X-CSRF-TOKEN` header returned by `/api/auth/csrf`. Passwords must be 8–72 characters. Registration names must be 2–80 characters. The session cookie is HTTP-only and `SameSite=Lax`; set `SESSION_COOKIE_SECURE=true` when serving over HTTPS.

Create a local test account from PowerShell (the same web session stores the CSRF and session cookies):

```powershell
$session = New-Object Microsoft.PowerShell.Commands.WebRequestSession
$csrf = Invoke-RestMethod -WebSession $session http://localhost:5000/api/auth/csrf
$account = @{ name = "Test User"; email = "test@example.com"; password = "ExamplePass123!" } | ConvertTo-Json
Invoke-RestMethod -Method Post -WebSession $session -Uri http://localhost:5000/api/auth/register -Headers @{ "X-CSRF-TOKEN" = $csrf.token } -ContentType "application/json" -Body $account
```

The login page calls `/api/auth/csrf` and `/api/auth/login`, sends credentials with the session cookie, and redirects to the home page after successful login. Open it through Live Server at `http://localhost:<port>/frontend/login/login.html`; use `localhost` consistently so the browser sends the session cookie. The AI design endpoint remains usable by the frontend without a CSRF header.
