# syntax=docker/dockerfile:1

ARG NODE_IMAGE=node:22-alpine
ARG JDK_IMAGE=eclipse-temurin:25-jdk
ARG JRE_IMAGE=eclipse-temurin:25-jre

# -----------------------------------------------------------------------------
# Stage 1: Build admin frontend (pages/admin)
# -----------------------------------------------------------------------------
FROM --platform=$BUILDPLATFORM ${NODE_IMAGE} AS admin-builder

ARG NPM_REGISTRY=""

WORKDIR /build/pages/admin

COPY pages/admin/package.json pages/admin/package-lock.json ./
RUN --mount=type=cache,target=/root/.npm \
    npm ci ${NPM_REGISTRY:+--registry=${NPM_REGISTRY}}

COPY pages/admin/ ./
RUN npm run build

# -----------------------------------------------------------------------------
# Stage 2: Build entrance frontend (pages/entrance)
# -----------------------------------------------------------------------------
FROM --platform=$BUILDPLATFORM ${NODE_IMAGE} AS entrance-builder

ARG NPM_REGISTRY=""

WORKDIR /build/pages/entrance

COPY pages/entrance/package.json pages/entrance/package-lock.json ./
RUN --mount=type=cache,target=/root/.npm \
    npm ci ${NPM_REGISTRY:+--registry=${NPM_REGISTRY}}

COPY pages/entrance/ ./
RUN npm run build

# -----------------------------------------------------------------------------
# Stage 3: Assemble frontend assets and build Spring Boot fat JAR
# -----------------------------------------------------------------------------
FROM --platform=$BUILDPLATFORM ${JDK_IMAGE} AS backend-builder

ARG MAVEN_PROFILES=""

WORKDIR /build

COPY .mvn/ .mvn/
COPY mvnw pom.xml ./
RUN chmod +x mvnw

COPY src/ src/

COPY --from=admin-builder /build/pages/admin/dist/assets/admin ./src/main/resources/static/assets/admin
COPY --from=admin-builder /build/pages/admin/dist/index.html ./src/main/resources/templates/admin/index.html
COPY --from=entrance-builder /build/pages/entrance/dist/assets/entrance ./src/main/resources/static/assets/entrance
COPY --from=entrance-builder /build/pages/entrance/dist/index.html ./src/main/resources/templates/entrance/index.html

RUN --mount=type=cache,target=/root/.m2 \
    ./mvnw --batch-mode -U clean package -DskipTests \
    ${MAVEN_PROFILES:+-P${MAVEN_PROFILES}} && \
    cp target/*.jar /build/app.jar

# -----------------------------------------------------------------------------
# Stage 4: Minimal runtime image
# -----------------------------------------------------------------------------
FROM ${JRE_IMAGE} AS runtime

WORKDIR /app

COPY --from=backend-builder /build/app.jar /app/app.jar
COPY run.sh /app/run.sh

RUN chmod +x /app/run.sh

EXPOSE 8080

ENTRYPOINT ["./run.sh"]
