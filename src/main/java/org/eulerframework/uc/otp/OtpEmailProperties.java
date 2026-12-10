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

package org.eulerframework.uc.otp;

import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * Configuration properties selecting the active email OTP delivery gateway,
 * bound under the {@code otp.email.*} namespace.
 */
@ConfigurationProperties(prefix = "otp.email")
public class OtpEmailProperties {

    /**
     * Active email OTP delivery provider. Defaults to {@link Provider#NONE}
     * (all email OTP gateways disabled); set to {@link Provider#RESEND} or
     * {@link Provider#SENDGRID} to activate the corresponding gateway.
     */
    private Provider provider = Provider.NONE;

    public Provider getProvider() {
        return provider;
    }

    public void setProvider(Provider provider) {
        this.provider = provider;
    }

    public enum Provider {

        /**
         * Deliver email OTPs via the Resend Templates API.
         */
        RESEND,

        /**
         * Deliver email OTPs via the SendGrid v3 mail send API.
         */
        SENDGRID,

        /**
         * Disable all configured email OTP gateways.
         */
        NONE
    }
}
