# euler-service-auth

Euler Authorization Server — an OAuth 2.0 / OIDC authorization server and user center built with Spring Boot 4, Java 25, and [Euler Framework](https://eulerproject.io), with bundled React + Vite frontends (`pages/admin` and `pages/entrance`).

## Requirements

- **Docker Build (recommended)**: Docker with BuildKit enabled (no local JDK or Node.js required)
- **Local Build**:
  - JDK 25+
  - Node.js 22+
  - MySQL & Redis (for runtime)

## Project Structure

- `src/` — Spring Boot backend service (Maven)
- `pages/admin/` — Admin console frontend (React + Vite)
- `pages/entrance/` — Sign-in / authentication pages frontend (React + Vite)
- `.env.example` — Runtime environment variable template (MySQL, Redis, Google OAuth2, etc.)

## Docker Build & Run

The `Dockerfile` uses a multi-stage BuildKit build that compiles both frontends (`pages/admin` and `pages/entrance`) in parallel, packages the Spring Boot JAR with `./mvnw`, and produces a minimal JRE 25 runtime image.

### Build Image

```bash
# Default build (pulls Maven snapshots from Maven Central Portal Snapshots)
docker build -t euler-service-auth:latest .
```

Optional build arguments:

| Build Arg | Default | Description |
| :--- | :--- | :--- |
| `MAVEN_PROFILES` | *(empty)* | Extra Maven profile(s). Set `eulerproject-repo` to pull `-SNAPSHOT` dependencies from `repo.eulerproject.io` instead of Maven Central Snapshots. |
| `NPM_REGISTRY` | *(empty)* | Custom npm registry URL for `npm ci` (e.g., `https://registry.npmmirror.com`). |
| `NODE_IMAGE` | `node:22-alpine` | Node.js builder base image. |
| `JDK_IMAGE` | `eclipse-temurin:25-jdk` | JDK builder base image. |
| `JRE_IMAGE` | `eclipse-temurin:25-jre` | Runtime base image. |

Example multi-architecture build with optional mirrors:

```bash
docker buildx build --platform linux/amd64,linux/arm64 \
  --build-arg MAVEN_PROFILES=eulerproject-repo \
  --build-arg NPM_REGISTRY=https://registry.npmmirror.com \
  -t <registry>/euler-service-auth:<tag> \
  --push .
```

### Run Container

Copy `.env.example` to `.env` and fill in your database / Redis / OAuth2 settings, then mount it to `/app/.env` (loaded automatically by `run.sh`) or pass `--env-file`:

```bash
cp .env.example .env
docker run -d --name euler-service-auth \
  -p 8080:8080 \
  -v "$(pwd)/.env:/app/.env:ro" \
  euler-service-auth:latest
```

## Local Build & Development

### 1. Build Frontends

```bash
./pages/admin/build.sh
./pages/entrance/build.sh
```

Build outputs are copied into `src/main/resources/static/assets/{admin,entrance}` and `src/main/resources/templates/{admin,entrance}/index.html`.

### 2. Build Backend

```bash
# Default: pulls SNAPSHOT dependencies from Maven Central Portal Snapshots
./mvnw -U clean package -DskipTests

# Optional: pull SNAPSHOT dependencies from Euler Project private repository
./mvnw -U clean package -DskipTests -Peulerproject-repo
```

### 3. Run Locally

Configure `.env` (see `.env.example`) or `src/main/resources/application-local.yml` (excluded from packaged JARs), then start the application via IDE or:

```bash
./run.sh
```

## License

This project is licensed under the [Apache License 2.0](LICENSE).
