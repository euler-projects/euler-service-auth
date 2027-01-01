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

package org.eulerframework.uc.oauth2.service.jwk;

import org.eulerframework.uc.oauth2.service.jwk.keygen.JwkGenerator;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/**
 * JWK-specific bean wiring for the authorization server admin endpoints.
 *
 * <p>Persistent JWK storage ({@code JdbcJwkManageService}) is auto-configured
 * by the framework whenever {@code euler-security-crypto}, {@code JdbcOperations},
 * and a {@code JwkProtector} bean (e.g. via {@code euler.security.jwk.vault.master-keys})
 * are present. This configuration only contributes the server-side {@link JwkGenerator}.
 */
@Configuration(proxyBeanMethods = false)
public class JwkManageServiceConfiguration {

    @Bean
    public JwkGenerator jwkGenerator() {
        return new JwkGenerator();
    }
}
