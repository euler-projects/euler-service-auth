/*
 * Copyright 2013-present the original author or authors.
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *      https://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */
package org.eulerframework.uc.oauth2.model;

import org.eulerframework.security.jwk.JwkStatus;
import org.eulerframework.security.jwk.ManagedJwk;

import java.time.Instant;

/**
 * Read-only admin-API projection of a managed JWK. Projects purely from the
 * non-secret {@link ManagedJwk} metadata DTO without decrypting private key
 * material.
 *
 * @param kid        JWK {@code kid} claim
 * @param kty        JWK key type (e.g. {@code "RSA"}, {@code "EC"})
 * @param alg        JWK algorithm (e.g. {@code "RS256"}, {@code "ES256"})
 * @param use        JWK intended key use (e.g. {@code "sig"})
 * @param iat        JWK issue time
 * @param status     lifecycle status
 * @param hasPrivate {@code true} when the underlying JWK carries a private part
 */
public record JwkKeyView(
        String kid,
        String kty,
        String alg,
        String use,
        Instant iat,
        JwkStatus status,
        boolean hasPrivate) {

    /**
     * Project a {@link ManagedJwk} metadata DTO into its admin-facing view.
     */
    public static JwkKeyView from(ManagedJwk managedJwk) {
        return new JwkKeyView(
                managedJwk.getKid(),
                managedJwk.getKty(),
                managedJwk.getAlg(),
                managedJwk.getUse(),
                managedJwk.getIat(),
                managedJwk.getStatus(),
                Boolean.TRUE.equals(managedJwk.getHasPrivate()));
    }
}
