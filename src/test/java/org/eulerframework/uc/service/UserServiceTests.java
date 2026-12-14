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
package org.eulerframework.uc.service;

import org.eulerframework.resource.Tag;
import org.eulerframework.security.exception.EulerUserNotFountException;
import org.eulerframework.uc.dao.UserDao;
import org.eulerframework.uc.entity.AuthorityEntity;
import org.eulerframework.uc.entity.UserAuthorityEntity;
import org.eulerframework.uc.entity.UserEntity;
import org.eulerframework.uc.entity.UserTagEntity;
import org.eulerframework.uc.model.Authority;
import org.eulerframework.uc.model.UserDto;
import org.eulerframework.uc.repository.UserAuthorityRepository;
import org.eulerframework.uc.repository.UserRepository;
import org.eulerframework.uc.repository.UserTagRepository;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.MockitoAnnotations;

import java.util.Collections;
import java.util.List;
import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

class UserServiceTests {

    private static final String USER_ID = "user-1";

    @Mock
    UserDao userDao;

    @Mock
    UserRepository userRepository;

    @Mock
    UserAuthorityRepository userAuthorityRepository;

    @Mock
    UserTagRepository userTagRepository;

    private AutoCloseable mocks;
    private UserService service;

    @BeforeEach
    void setUp() {
        this.mocks = MockitoAnnotations.openMocks(this);
        this.service = new UserService();
        this.service.setUserDao(this.userDao);
        this.service.setUserRepository(this.userRepository);
        this.service.setUserAuthorityRepository(this.userAuthorityRepository);
        this.service.setUserTagRepository(this.userTagRepository);
    }

    @AfterEach
    void tearDown() throws Exception {
        this.mocks.close();
    }

    @Test
    void patchEnabledPreservesAuthoritiesTagsAndOtherFields() {
        UserEntity entity = persistedUser();
        when(this.userDao.queryUserEntityByUserId(USER_ID)).thenReturn(entity);

        UserDto patch = new UserDto();
        patch.setEnabled(false);
        this.service.patchUser(USER_ID, patch);

        ArgumentCaptor<UserEntity> captor = ArgumentCaptor.forClass(UserEntity.class);
        verify(this.userRepository).save(captor.capture());
        UserEntity saved = captor.getValue();
        assertThat(saved.getEnabled()).isFalse();
        assertThat(saved.getAccountNonExpired()).isTrue();
        assertThat(saved.getAccountNonLocked()).isTrue();
        assertThat(saved.getCredentialsNonExpired()).isTrue();
        assertThat(saved.getEmail()).isEqualTo("alice@example.com");
        assertThat(saved.getPhone()).isEqualTo("+8613800138000");

        verifyNoInteractions(this.userAuthorityRepository);
        verifyNoInteractions(this.userTagRepository);
    }

    @Test
    @SuppressWarnings("unchecked")
    void patchAuthoritiesUpdatesAuthoritiesWithoutTouchingStatusOrTags() {
        UserEntity entity = persistedUser();
        when(this.userDao.queryUserEntityByUserId(USER_ID)).thenReturn(entity);
        when(this.userDao.queryAuthorityEntity("user")).thenReturn(authorityEntity("user"));
        when(this.userDao.queryAuthorityEntity("admin")).thenReturn(authorityEntity("admin"));

        UserAuthorityEntity existingUserAuth = userAuthorityEntity(1L, "user");
        when(this.userDao.queryUserAuthoritiesByUserId(USER_ID)).thenReturn(List.of(existingUserAuth));

        UserDto patch = new UserDto();
        patch.setAuthorities(List.of(authority("user"), authority("admin")));
        this.service.patchUser(USER_ID, patch);

        verify(this.userAuthorityRepository, never()).deleteAllByIdInBatch(any());
        ArgumentCaptor<Iterable<UserAuthorityEntity>> addCaptor = ArgumentCaptor.forClass(Iterable.class);
        verify(this.userAuthorityRepository).saveAll(addCaptor.capture());
        assertThat(addCaptor.getValue())
                .extracting(UserAuthorityEntity::getAuthority)
                .containsExactly("admin");

        verifyNoInteractions(this.userTagRepository);
        verify(this.userRepository).save(entity);
        assertThat(entity.getEnabled()).isTrue();
        assertThat(entity.getEmail()).isEqualTo("alice@example.com");
    }

    @Test
    void patchEmptyAuthoritiesClearsExistingAuthorities() {
        UserEntity entity = persistedUser();
        when(this.userDao.queryUserEntityByUserId(USER_ID)).thenReturn(entity);

        UserAuthorityEntity existingUserAuth = userAuthorityEntity(1L, "user");
        when(this.userDao.queryUserAuthoritiesByUserId(USER_ID)).thenReturn(List.of(existingUserAuth));

        UserDto patch = new UserDto();
        patch.setAuthorities(Collections.emptyList());
        this.service.patchUser(USER_ID, patch);

        verify(this.userAuthorityRepository).deleteAllByIdInBatch(Set.of(1L));
        verify(this.userAuthorityRepository, never()).saveAll(any());
    }

    @Test
    @SuppressWarnings("unchecked")
    void patchTagsUpdatesTagsWithoutTouchingAuthorities() {
        UserEntity entity = persistedUser();
        when(this.userDao.queryUserEntityByUserId(USER_ID)).thenReturn(entity);

        UserTagEntity existingTag = new UserTagEntity();
        existingTag.setId(10L);
        existingTag.setUserId(USER_ID);
        existingTag.setTagKey("env");
        existingTag.setTagValue("dev");
        when(this.userDao.queryUserTagEntitiesByUserId(USER_ID)).thenReturn(List.of(existingTag));

        UserDto patch = new UserDto();
        patch.setTags(List.of(new Tag("env", "prod")));
        this.service.patchUser(USER_ID, patch);

        verifyNoInteractions(this.userAuthorityRepository);
        verify(this.userTagRepository, never()).deleteAllByIdInBatch(any());
        ArgumentCaptor<Iterable<UserTagEntity>> saveCaptor = ArgumentCaptor.forClass(Iterable.class);
        verify(this.userTagRepository).saveAll(saveCaptor.capture());
        assertThat(saveCaptor.getValue())
                .extracting(UserTagEntity::getTagKey, UserTagEntity::getTagValue)
                .containsExactly(org.assertj.core.groups.Tuple.tuple("env", "prod"));
    }

    @Test
    void patchEmptyEmailAndPhoneClearsToNull() {
        UserEntity entity = persistedUser();
        when(this.userDao.queryUserEntityByUserId(USER_ID)).thenReturn(entity);

        UserDto patch = new UserDto();
        patch.setEmail("");
        patch.setPhone("");
        this.service.patchUser(USER_ID, patch);

        assertThat(entity.getEmail()).isNull();
        assertThat(entity.getPhone()).isNull();
        assertThat(entity.getEnabled()).isTrue();
    }

    @Test
    void patchUnknownUserThrowsNotFound() {
        when(this.userDao.queryUserEntityByUserId("missing")).thenReturn(null);

        UserDto patch = new UserDto();
        patch.setEnabled(false);
        assertThatThrownBy(() -> this.service.patchUser("missing", patch))
                .isInstanceOf(EulerUserNotFountException.class);
        verify(this.userRepository, never()).save(any());
    }

    private static UserEntity persistedUser() {
        UserEntity entity = new UserEntity();
        entity.setUserId(USER_ID);
        entity.setUsername("alice");
        entity.setPassword("{bcrypt}hash");
        entity.setEmail("alice@example.com");
        entity.setPhone("+8613800138000");
        entity.setAccountNonExpired(true);
        entity.setAccountNonLocked(true);
        entity.setCredentialsNonExpired(true);
        entity.setEnabled(true);
        return entity;
    }

    private static Authority authority(String name) {
        Authority authority = new Authority();
        authority.setAuthority(name);
        return authority;
    }

    private static AuthorityEntity authorityEntity(String name) {
        AuthorityEntity entity = new AuthorityEntity();
        entity.setAuthority(name);
        return entity;
    }

    private static UserAuthorityEntity userAuthorityEntity(Long id, String authority) {
        UserAuthorityEntity entity = new UserAuthorityEntity();
        entity.setId(id);
        entity.setUserId(USER_ID);
        entity.setAuthority(authority);
        return entity;
    }
}
