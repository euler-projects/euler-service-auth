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

package org.eulerframework.uc.resend;

import org.eulerframework.security.authentication.otp.DelegatingOneTimePasswordChannel;
import org.eulerframework.security.authentication.otp.OneTimePasswordDelivering;
import org.eulerframework.security.authentication.otp.SingleOneTimePasswordChannel;
import org.eulerframework.uc.otp.OneTimePasswordChannelConfiguration;
import org.eulerframework.uc.otp.OtpEmailProperties;
import org.eulerframework.uc.sendgrid.SendGridEmailConfiguration;
import org.eulerframework.uc.sendgrid.SendGridEmailOneTimePasswordChannel;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;

import java.util.List;
import java.util.concurrent.CompletableFuture;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class OneTimePasswordChannelConfigurationTests {

    private final ApplicationContextRunner contextRunner = new ApplicationContextRunner()
            .withUserConfiguration(
                    OneTimePasswordChannelConfiguration.class,
                    ResendEmailConfiguration.class,
                    SendGridEmailConfiguration.class);

    @Test
    void defaultsToNoneAndSkipsUnselectedProviderProperties() {
        contextRunner
                .withPropertyValues(
                        "resend.api-key=${UNSET_RESEND_APIKEY}",
                        "resend.templates.default=${UNSET_RESEND_TEMPLATE}",
                        "sendgrid.api-key=${UNSET_SENDGRID_APIKEY}",
                        "sendgrid.templates.default=${UNSET_SENDGRID_TEMPLATE}")
                .run(context -> {
                    assertThat(context).hasNotFailed();
                    assertThat(context.getBean(OtpEmailProperties.class).getProvider())
                            .isEqualTo(OtpEmailProperties.Provider.NONE);
                    assertThat(context).doesNotHaveBean(ResendEmailOneTimePasswordChannel.class);
                    assertThat(context).doesNotHaveBean(SendGridEmailOneTimePasswordChannel.class);
                    // Falls back to StdoutOneTimePasswordChannel which supports any channel.
                    assertThat(context.getBean(DelegatingOneTimePasswordChannel.class).supports("email")).isTrue();
                });
    }

    @Test
    void activatesOnlyResendWhenProviderIsResend() {
        contextRunner
                .withPropertyValues(
                        "otp.email.provider=resend",
                        "resend.api-key=re_test_key",
                        "resend.from.email=no-reply@eulerproject.org",
                        "resend.templates.default=otp-default",
                        "sendgrid.api-key=SG.test_key",
                        "sendgrid.from.email=no-reply@eulerproject.org",
                        "sendgrid.templates.default=d-123456")
                .run(context -> {
                    assertThat(context.getBean(OtpEmailProperties.class).getProvider())
                            .isEqualTo(OtpEmailProperties.Provider.RESEND);
                    assertThat(context).hasSingleBean(ResendEmailOneTimePasswordChannel.class);
                    assertThat(context).doesNotHaveBean(SendGridEmailOneTimePasswordChannel.class);
                    assertThat(context.getBean(DelegatingOneTimePasswordChannel.class).supports("email")).isTrue();
                    assertThat(context.getBean(DelegatingOneTimePasswordChannel.class).supports("sms")).isFalse();
                });
    }

    @Test
    void failsStartupWhenResendSelectedWithoutApiKey() {
        contextRunner
                .withPropertyValues(
                        "otp.email.provider=resend",
                        "resend.templates.default=otp-default")
                .run(context -> {
                    assertThat(context).hasFailed();
                    assertThat(context.getStartupFailure())
                            .hasRootCauseInstanceOf(IllegalArgumentException.class)
                            .hasStackTraceContaining("resend.api-key must be configured");
                });
    }

    @Test
    void activatesOnlySendGridWhenProviderIsSendGrid() {
        contextRunner
                .withPropertyValues(
                        "otp.email.provider=sendgrid",
                        "resend.api-key=re_test_key",
                        "resend.from.email=no-reply@eulerproject.org",
                        "resend.templates.default=otp-default",
                        "sendgrid.api-key=SG.test_key",
                        "sendgrid.from.email=no-reply@eulerproject.org",
                        "sendgrid.templates.default=d-123456")
                .run(context -> {
                    assertThat(context.getBean(OtpEmailProperties.class).getProvider())
                            .isEqualTo(OtpEmailProperties.Provider.SENDGRID);
                    assertThat(context).hasSingleBean(SendGridEmailOneTimePasswordChannel.class);
                    assertThat(context).doesNotHaveBean(ResendEmailOneTimePasswordChannel.class);
                    assertThat(context.getBean(DelegatingOneTimePasswordChannel.class).supports("email")).isTrue();
                });
    }

    @Test
    void failsStartupWhenSendGridSelectedWithoutApiKey() {
        contextRunner
                .withPropertyValues(
                        "otp.email.provider=sendgrid",
                        "sendgrid.from.email=no-reply@eulerproject.org",
                        "sendgrid.templates.default=d-123456")
                .run(context -> {
                    assertThat(context).hasFailed();
                    assertThat(context.getStartupFailure())
                            .hasRootCauseInstanceOf(IllegalArgumentException.class)
                            .hasStackTraceContaining("sendgrid.api-key must be configured");
                });
    }

    @Test
    void disablesBothEmailGatewaysWhenProviderIsNone() {
        contextRunner
                .withPropertyValues(
                        "otp.email.provider=none",
                        "resend.api-key=re_test_key",
                        "resend.templates.default=otp-default",
                        "sendgrid.api-key=SG.test_key",
                        "sendgrid.from.email=no-reply@eulerproject.org",
                        "sendgrid.templates.default=d-123456")
                .run(context -> {
                    assertThat(context.getBean(OtpEmailProperties.class).getProvider())
                            .isEqualTo(OtpEmailProperties.Provider.NONE);
                    assertThat(context).doesNotHaveBean(ResendEmailOneTimePasswordChannel.class);
                    assertThat(context).doesNotHaveBean(SendGridEmailOneTimePasswordChannel.class);
                    // Falls back to StdoutOneTimePasswordChannel which supports any channel.
                    assertThat(context.getBean(DelegatingOneTimePasswordChannel.class).supports("email")).isTrue();
                });
    }

    @Test
    void rejectsUnknownEmailProviderValue() {
        contextRunner
                .withPropertyValues("otp.email.provider=invalid")
                .run(context -> assertThat(context).hasFailed());
    }

    @Test
    void failsFastOnDuplicateChannelRegistration() {
        OneTimePasswordChannelConfiguration configuration = new OneTimePasswordChannelConfiguration();
        SingleOneTimePasswordChannel first = stubChannel("email");
        SingleOneTimePasswordChannel second = stubChannel("EMAIL");

        assertThatThrownBy(() -> configuration.oneTimePasswordChannel(List.of(first, second)))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("Duplicate OneTimePasswordChannel");
    }

    private static SingleOneTimePasswordChannel stubChannel(String channelName) {
        return new SingleOneTimePasswordChannel() {
            @Override
            public String getChannel() {
                return channelName;
            }

            @Override
            public CompletableFuture<Void> send(OneTimePasswordDelivering delivering) {
                return CompletableFuture.completedFuture(null);
            }
        };
    }
}
